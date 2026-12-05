<?php
// app/Http/Controllers/Api/CallLogController.php
namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\CallLog;
use App\Models\Lead;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Http;

class CallLogController extends Controller
{
    // Statuses jo "missed" shumar hotay hain (inbound)
    private const MISSED_STATUSES = [
        'missed', 'voicemail', 'no-answer', 'no_answer',
        'timeout', 'failed', 'unanswered', 'busy',
    ];

    // Match a raw phone number against Leads.phone, ignoring formatting/country code.
    public static function resolveClientName(string $rawNumber): ?string
    {
        $digits = preg_replace('/\D/', '', $rawNumber);
        $last10 = substr($digits, -10);
        if (strlen($last10) < 7) return null;

        $lead = Lead::where('phone', 'like', "%{$last10}")->first();
        return $lead?->client_name;
    }

    /**
     * Call history (Dialer page).
     * ?type=all (default) | missed | voicemail
     * ?limit=25
     */
    public function index(Request $request): JsonResponse
    {
        $limit = min(max((int) $request->query('limit', 25), 1), 200);
        $type  = $request->query('type', 'all');

        $query = CallLog::orderBy('created_at', 'desc');

        if ($type === 'missed') {
            $query->where('direction', 'inbound')
                ->where(function ($q) {
                    $q->whereIn('status', self::MISSED_STATUSES)
                      ->orWhereNotNull('voicemail_url');
                });
        } elseif ($type === 'voicemail') {
            $query->whereNotNull('voicemail_url')->where('voicemail_url', '!=', '');
        }

        $logs = $query->limit($limit)->get()->map(function ($log) {
            $arr = $log->toArray();
            $arr['has_voicemail'] = !empty($log->voicemail_url);
            return $arr;
        });

        $missedUnseen = CallLog::where('direction', 'inbound')
            ->where('is_seen', false)
            ->where(function ($q) {
                $q->whereIn('status', self::MISSED_STATUSES)
                  ->orWhereNotNull('voicemail_url');
            })
            ->count();

        return response()->json([
            'data'          => $logs,
            'missed_unseen' => $missedUnseen,
        ]);
    }

    // Incoming call ring hotay hi frontend name lookup karta hai
    public function lookupCaller(Request $request): JsonResponse
    {
        $request->validate(['phone' => 'required']);
        $name = self::resolveClientName((string) $request->query('phone'));
        return response()->json(['client_name' => $name]);
    }

    // ---------------------------------------------------------------
    // Vonage helpers
    // ---------------------------------------------------------------
    private function vonageJwt(): ?string
    {
        $applicationId  = config('services.vonage.application_id');
        $privateKeyPath = base_path(config('services.vonage.private_key'));

        if (!$applicationId || !file_exists($privateKeyPath)) {
            return null;
        }

        $privateKey = file_get_contents($privateKeyPath);
        $b64 = fn ($s) => str_replace(['+', '/', '='], ['-', '_', ''], base64_encode($s));

        $header  = ['alg' => 'RS256', 'typ' => 'JWT'];
        $payload = [
            'iat'            => time(),
            'exp'            => time() + 300,
            'jti'            => bin2hex(random_bytes(16)),
            'application_id' => $applicationId,
        ];

        $data = $b64(json_encode($header)) . '.' . $b64(json_encode($payload));
        openssl_sign($data, $sig, $privateKey, OPENSSL_ALGO_SHA256);

        return $data . '.' . $b64($sig);
    }

    private function hangupLeg(string $jwt, string $legUuid): void
    {
        Http::withOptions(['verify' => false])
            ->withToken($jwt)
            ->put("https://api.nexmo.com/v1/calls/{$legUuid}", ['action' => 'hangup']);
    }

    private function listLegs(string $jwt, string $conversationUuid): array
    {
        $res = Http::withOptions(['verify' => false])
            ->withToken($jwt)
            ->get('https://api.nexmo.com/v1/calls', ['conversation_uuid' => $conversationUuid]);

        return $res->successful() ? ($res->json('_embedded.calls') ?? []) : [];
    }

    // ---------------------------------------------------------------
    // Portal ne call end / decline ki
    // ---------------------------------------------------------------
    public function markEnded(Request $request): JsonResponse
    {
        $request->validate([
            'phone'             => 'nullable|string',
            'call_uuid'         => 'nullable|string',
            'conversation_uuid' => 'nullable|string',
            'was_outbound'      => 'nullable|boolean',
        ]);

        $query = CallLog::whereNull('ended_at');

        if ($request->filled('conversation_uuid')) {
            $query->where('conversation_uuid', $request->input('conversation_uuid'));
        } elseif ($request->filled('phone')) {
            $digits = preg_replace('/\D/', '', $request->input('phone'));
            $last10 = substr($digits, -10);
            $query->where('phone_number', 'like', "%{$last10}");
        } else {
            return response()->json(['success' => false, 'message' => 'Missing identifier'], 422);
        }

        $log = $query->orderBy('created_at', 'desc')->first();

        if (!$log) {
            return response()->json(['success' => true]);
        }

        $hasVoicemail = $log->status === 'voicemail' || !empty($log->voicemail_url);

        $log->ended_at = now();

        if ($log->answered_at) {
            $log->duration = (int) abs($log->answered_at->diffInSeconds($log->ended_at));
            if (!$hasVoicemail) $log->status = 'completed';
        } elseif ($log->direction === 'inbound') {
            if (!$hasVoicemail) {
                $log->status  = 'missed';
                $log->is_seen = false;
            }
        } elseif (!$hasVoicemail) {
            $log->status = 'cancelled';
        }

        $log->save();

        // ---- Vonage leg hangup ----
        try {
            $jwt = $this->vonageJwt();
            if (!$jwt) {
                return response()->json(['success' => true]);
            }

            $targetCallUuid = $request->input('call_uuid');
            $convUuid       = $request->input('conversation_uuid') ?: $log->conversation_uuid;

            if ($log->direction === 'inbound' && !$log->answered_at && $convUuid) {
                // Inbound unanswered (decline): SIRF portal app leg hangup karo.
                // Client wali PSTN leg ko voicemail NCCO (connect-fallback) sambhal leti hai.
                $hungup = false;
                foreach ($this->listLegs($jwt, $convUuid) as $c) {
                    $legUuid   = $c['uuid'] ?? null;
                    $legStatus = strtolower((string) ($c['status'] ?? ''));
                    $isAppLeg  = (($c['to']['type'] ?? '') === 'app')
                              && (($c['to']['user'] ?? '') === 'tgp_portal_user');

                    if ($legUuid && $isAppLeg && in_array($legStatus, ['started', 'ringing', 'answered'], true)) {
                        $this->hangupLeg($jwt, $legUuid);
                        $hungup = true;
                    }
                }

                // NOTE: yahan $targetCallUuid par fallback hangup ab nahi karte —
                // inbound me wo PSTN leg ho sakti hai aur usay hangup karna "blank call / VM nahi" ki wajah tha.
            } elseif ($targetCallUuid) {
                $this->hangupLeg($jwt, $targetCallUuid);
            } elseif ($convUuid && $log->direction === 'outbound') {
                foreach ($this->listLegs($jwt, $convUuid) as $c) {
                    if (!empty($c['uuid']) && in_array($c['status'] ?? '', ['started', 'ringing', 'answered'], true)) {
                        $this->hangupLeg($jwt, $c['uuid']);
                    }
                }
            }
        } catch (\Throwable $e) {
            \Log::warning('Vonage hangup failed: ' . $e->getMessage());
        }

        return response()->json(['success' => true]);
    }

    // ---------------------------------------------------------------
    // Call log delete (Dialer page). Frontend 5s Undo ke baad hi yeh call karta hai.
    // ---------------------------------------------------------------
    public function bulkDestroy(Request $request): JsonResponse
    {
        $data = $request->validate([
            'ids'   => 'required|array|min:1|max:200',
            'ids.*' => 'integer',
        ]);

        $deleted = CallLog::whereIn('id', $data['ids'])->delete();

        return response()->json(['success' => true, 'deleted' => $deleted]);
    }

    // ---------------------------------------------------------------
    // Top-bar missed calls: SIRF unseen. Dekh liye to list se hat jaati hain
    // (poori history Dialer page ke Call Log me rehti hai).
    // ---------------------------------------------------------------
    public function missedCalls(): JsonResponse
    {
        $base = CallLog::where('direction', 'inbound')
            ->where('is_seen', false)
            ->where(function ($q) {
                $q->whereIn('status', self::MISSED_STATUSES)
                  ->orWhereNotNull('voicemail_url');
            });

        $unreadCount = (clone $base)->count();

        $missed = $base->orderBy('created_at', 'desc')
            ->limit(30)
            ->get()
            ->map(function ($log) {
                $arr = $log->toArray();
                $arr['has_voicemail'] = !empty($log->voicemail_url);
                return $arr;
            });

        return response()->json([
            'unread_count' => $unreadCount,
            'data'         => $missed,
        ]);
    }

    public function markAllSeen(): JsonResponse
    {
        CallLog::where('is_seen', false)->update(['is_seen' => true]);
        return response()->json(['success' => true]);
    }
}