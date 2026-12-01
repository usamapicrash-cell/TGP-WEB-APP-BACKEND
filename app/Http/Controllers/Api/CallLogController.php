<?php
// app/Http/Controllers/Api/CallLogController.php
namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\CallLog;
use App\Models\Lead;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;

class CallLogController extends Controller
{
    // Match a raw phone number against Leads.phone, ignoring formatting/country code.
    // ⚠️ ASSUMPTION: Lead.phone may or may not include +1 — we compare on last 10 digits.
    public static function resolveClientName(string $rawNumber): ?string
    {
        $digits = preg_replace('/\D/', '', $rawNumber);
        $last10 = substr($digits, -10);
        if (strlen($last10) < 7) return null;

        $lead = Lead::where('phone', 'like', "%{$last10}")->first();
        return $lead?->client_name;
    }

    public function index(Request $request): JsonResponse
    {
        $logs = CallLog::orderBy('created_at', 'desc')
            ->limit($request->query('limit', 25))
            ->get();

        return response()->json(['data' => $logs]);
    }

    // Used by the frontend the moment an incoming call rings, so the widget
    // can show a name instead of a bare number before the call is answered.
    public function lookupCaller(Request $request): JsonResponse
    {
        $request->validate(['phone' => 'required']);
        $name = self::resolveClientName($request->query('phone'));
        return response()->json(['client_name' => $name]);
    }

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
            $query->where('conversation_uuid',$request->input('conversation_uuid'));
        } elseif ($request->filled('phone')) {
            $digits = preg_replace('/\D/', '',$request->input('phone'));
            $last10 = substr($digits, -10);
            $query->where('phone_number', 'like', "\%{$last10}");
        } else {
            return response()->json(['success' => false, 'message' => 'Missing identifier'], 422);
        }

        $log =$query->orderBy('created_at', 'desc')->first();

        if ($log) {$log->ended_at = now();

            if ($log->answered_at) {$log->duration = (int) abs($log->answered_at->diffInSeconds($log->ended_at));
                if ($log->status !== 'voicemail' && empty($log->voicemail_url)) {$log->status = 'completed';
                }
            } elseif ($log->direction === 'inbound' && $log->status !== 'voicemail' && empty($log->voicemail_url)) {
                $log->status  = 'missed';$log->is_seen = false;
            } elseif ($log->status !== 'voicemail' && empty($log->voicemail_url)) {$log->status = 'cancelled';
            }

            $log->save();

            // Vonage Call Control API: leg / call hangup
            try {
                $applicationId  = config('services.vonage.application_id');$privateKeyPath = base_path(config('services.vonage.private_key'));

                if ($applicationId && file_exists($privateKeyPath)) {
                    $privateKey = file_get_contents($privateKeyPath);
                    $header     = ['alg' => 'RS256', 'typ' => 'JWT'];$payload    = [
                        'iat'            => time(),
                        'exp'            => time() + 300,
                        'jti'            => bin2hex(random_bytes(16)),
                        'application_id' => $applicationId,
                    ];
                    $b64H = str_replace(['+', '/', '='], ['-', '_', ''], base64_encode(json_encode($header)));$b64P = str_replace(['+', '/', '='], ['-', '_', ''], base64_encode(json_encode($payload)));$data = $b64H . '.' .$b64P;
                    openssl_sign($data,$sig, $privateKey, OPENSSL_ALGO_SHA256);$jwt = $data . '.' . str_replace(['+', '/', '='], ['-', '_', ''], base64_encode($sig));

                    $targetCallUuid = $request->input('call_uuid');$convUuid       = $request->input('conversation_uuid') ?:$log->conversation_uuid;

                    // Inbound unanswered cut: sirf tgp_portal_user app leg hangup karein taake client voicemail par jaye
                    if ($log->direction === 'inbound' && !$log->answered_at && $convUuid) {$callsRes = \Illuminate\Support\Facades\Http::withOptions(['verify' => false])
                            ->withToken($jwt)
                            ->get('https://api.nexmo.com/v1/calls', [
                                'conversation_uuid' => $convUuid,
                            ]);

                        $hungupAnyAppLeg = false;
                        if ($callsRes->successful()) {
                            $embeddedCalls =$callsRes->json('_embedded.calls') ?? [];
                            foreach ($embeddedCalls as$c) {
                                $legUuid   =$c['uuid'] ?? null;
                                $legStatus = strtolower((string) ($c['status'] ?? ''));$isAppLeg  = (($c['to']['type'] ?? '') === 'app' && ($c['to']['user'] ?? '') === 'tgp_portal_user');

                                if ($legUuid && $isAppLeg && in_array($legStatus, ['started', 'ringing', 'answered'], true)) {
                                    \Illuminate\Support\Facades\Http::withOptions(['verify' => false])
                                        ->withToken($jwt)
                                        ->put("https://api.nexmo.com/v1/calls/{$legUuid}", [
                                            'action' => 'hangup',
                                        ]);
                                    $hungupAnyAppLeg = true;
                                }
                            }
                        }

                        if (!$hungupAnyAppLeg &&$targetCallUuid) {
                            \Illuminate\Support\Facades\Http::withOptions(['verify' => false])
                                ->withToken($jwt)
                                ->put("https://api.nexmo.com/v1/calls/{$targetCallUuid}", [
                                    'action' => 'hangup',
                                ]);
                        }
                    } elseif ($targetCallUuid) {
                        \Illuminate\Support\Facades\Http::withOptions(['verify' => false])
                            ->withToken($jwt)
                            ->put("https://api.nexmo.com/v1/calls/{$targetCallUuid}", [
                                'action' => 'hangup',
                            ]);
                    } elseif ($convUuid && $log->direction === 'outbound') {$callsRes = \Illuminate\Support\Facades\Http::withOptions(['verify' => false])
                            ->withToken($jwt)
                            ->get('https://api.nexmo.com/v1/calls', [
                                'conversation_uuid' => $convUuid,
                            ]);

                        if ($callsRes->successful()) {
                            $embeddedCalls =$callsRes->json('_embedded.calls') ?? [];
                            foreach ($embeddedCalls as$c) {
                                if (!empty($c['uuid']) && in_array($c['status'] ?? '', ['started', 'ringing', 'answered'], true)) {
                                    \Illuminate\Support\Facades\Http::withOptions(['verify' => false])
                                        ->withToken($jwt)
                                        ->put("https://api.nexmo.com/v1/calls/{$c['uuid']}", [
                                            'action' => 'hangup',
                                        ]);
                                }
                            }
                        }
                    }
                }
            } catch (\Throwable $e) { \Log::warning('Vonage hangup failed: ' .$e->getMessage());
            }
        }

        return response()->json(['success' => true]);
    }

    public function missedCalls(): JsonResponse
    {
        $missed = CallLog::where('direction', 'inbound')
            ->whereIn('status', ['missed', 'voicemail', 'no-answer', 'no_answer', 'timeout', 'failed', 'unanswered', 'busy'])
            ->orderBy('created_at', 'desc')
            ->limit(30)
            ->get();

        $unreadCount = $missed->where('is_seen', false)->count();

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