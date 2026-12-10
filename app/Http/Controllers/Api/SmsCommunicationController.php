<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use App\Models\SmsLog;
use Illuminate\Support\Facades\Http;
use App\Events\SmsActivityUpdated;

class SmsCommunicationController extends Controller
{
    // Constructor ki ab koi zaroorat nahi kyunki hum direct HTTP call use kar rahe hain

    // ------------------------------------------------------------------
    // Phone helpers
    // DB me numbers mixed format me hain (+1541..., 1541..., 541...), is liye hamesha
    // last 10 digits par match karte hain.
    // ------------------------------------------------------------------
    private function last10(?string $raw): string
    {
        $digits = preg_replace('/\D/', '', (string) $raw);
        return substr($digits, -10);
    }

    // Store karne ke liye ek hi format: +<country><number>. 10 digit ho to US/CA (+1) maan lete hain.
    private function normalizePhone(?string $raw): string
    {
        $digits = preg_replace('/\D/', '', (string) $raw);
        if (strlen($digits) === 10) {
            $digits = '1' . $digits;
        }
        return '+' . $digits;
    }

    // Realtime signal: text bheje bagair sirf "kuch badla hai" batata hai, frontend authenticated API se refetch karta hai.
    private function notifySmsActivity(SmsLog $log, string $reason): void
    {
        try {
            event(new SmsActivityUpdated($this->last10($log->phone_number), $reason, (int) $log->id, (string) $log->status));
        } catch (\Throwable $e) {
            \Log::warning('SMS activity broadcast failed: ' . $e->getMessage());
        }
    }

    // --- Fetch History Endpoint ---
    public function getHistory(Request $request) {
        $request->validate(['phone' => 'required']);

        $last10 = $this->last10($request->input('phone'));
        if (strlen($last10) < 7) {
            return response()->json(['messages' => []]);
        }

        $logs = SmsLog::where('phone_number', 'like', "%{$last10}")
            ->orderBy('created_at', 'asc')
            ->orderBy('id', 'asc')
            ->get();

        $messages = $logs->map(function ($log) {
            return [
                'id'         => $log->id,
                'type'       => $log->type,
                'text'       => $log->text,
                'status'     => $log->status,
                'time'       => $log->created_at->format('h:i A'),
                'created_at' => $log->created_at->toIso8601String(),
            ];
        });

        // History khul gayi = incoming messages read
        SmsLog::where('phone_number', 'like', "%{$last10}")
            ->where('type', 'incoming')
            ->where('status', 'unread')
            ->update(['status' => 'read']);

        return response()->json(['messages' => $messages]);
    }

    // --- Send Outbound SMS Endpoint (Direct HTTP) ---
    public function sendSms(Request $request) {
        $request->validate([
            'to' => 'required',
            'message' => 'required'
        ]);

        $storedPhone = $this->normalizePhone($request->to);
        $toDigits    = ltrim($storedPhone, '+');

        try {
            if (!config('services.vonage.key') || !config('services.vonage.secret')) {
                throw new \Exception('Vonage API key or secret is missing in config/services.php or .env.');
            }

            $smsPayload = [
                'api_key'    => config('services.vonage.key'),
                'api_secret' => config('services.vonage.secret'),
                'to'         => $toDigits,
                'from'       => config('services.vonage.sms_from') ?? 'Glazier',
                'text'       => $request->message,
            ];

            // Har SMS ka delivery receipt (delivered / failed) seedha hamare webhook par maangte hain,
            // taake Vonage dashboard me alag se DLR URL set karna zaroori na rahe.
            $dlrUrl = $this->webhookUrl('/api/vonage/sms-status');
            if ($this->isPublicHttps($dlrUrl)) {
                $smsPayload['status-report-req'] = 1;
                $smsPayload['callback']          = $dlrUrl;
            } else {
                \Log::warning('SMS delivery receipt URL is not public https; set VONAGE_WEBHOOK_BASE_URL', ['url' => $dlrUrl]);
            }

            $response = Http::withOptions([
                'verify' => false,
                'curl'   => [
                    CURLOPT_SSL_VERIFYPEER => false,
                    CURLOPT_SSL_VERIFYHOST => false,
                ]
            ])->post('https://rest.nexmo.com/sms/json', $smsPayload);

            if ($response->successful()) {
                $resData = $response->json();
                $currentMessage = $resData['messages'][0] ?? null;

                if ($currentMessage && (int) $currentMessage['status'] === 0) {
                    // 'sent' = Vonage ne accept kiya. 'delivered' / 'failed' delivery receipt (DLR) webhook se update hota hai.
                    $log = SmsLog::create([
                        'phone_number'      => $storedPhone,
                        'type'              => 'outgoing',
                        'text'              => $request->message,
                        'vonage_message_id' => $currentMessage['message-id'] ?? null,
                        'status'            => 'sent'
                    ]);

                    return response()->json([
                        'id'         => $log->id,
                        'status'     => $log->status,
                        'time'       => $log->created_at->format('h:i A'),
                        'created_at' => $log->created_at->toIso8601String(),
                    ]);
                }

                $errorText = $currentMessage['error-text'] ?? 'Vonage SMS rejection error.';
                throw new \Exception("Vonage API Error: " . $errorText);
            }

            throw new \Exception("Could not connect to the Vonage gateway. HTTP status: " . $response->status());

        } catch (\Throwable $e) {
            // Fail hua message bhi history me "failed" ban kar save hota hai
            $failedId = null;
            try {
                $failed = SmsLog::create([
                    'phone_number' => $storedPhone,
                    'type'         => 'outgoing',
                    'text'         => $request->message,
                    'status'       => 'failed',
                ]);
                $failedId = $failed->id;
            } catch (\Throwable $inner) {
                \Log::warning('Failed SMS log save error: ' . $inner->getMessage());
            }

            return response()->json([
                'status' => 'failed',
                'id'     => $failedId,
                'error'  => $e->getMessage(),
            ], 500);
        }
    }

    // --- Vonage Webhook for Incoming Customer Replies ---
    public function handleInboundWebhook(Request $request) {
        \Log::info('Vonage Inbound SMS', $request->all());

        $from      = $request->input('msisdn');
        $text      = $request->input('text');
        $messageId = $request->input('messageId') ?: $request->input('message-id');

        if (!$from || !$text) return response()->json([], 200);

        // Vonage retry par duplicate na bane
        if ($messageId && SmsLog::where('vonage_message_id', $messageId)->exists()) {
            return response()->json([], 200);
        }

        $log = SmsLog::create([
            'phone_number'      => $this->normalizePhone($from),
            'type'              => 'incoming',
            'text'              => $text,
            'vonage_message_id' => $messageId,
            'status'            => 'unread'
        ]);

        $this->notifySmsActivity($log, 'incoming');

        return response()->json([], 200);
    }

    // --- Vonage Delivery Receipt (DLR) webhook: sent -> delivered / failed ---
    // Vonage Dashboard > Settings > SMS settings > "Delivery receipts" me URL:
    //   https://<your-domain>/api/vonage/sms-status   (POST)
    public function handleDeliveryReceipt(Request $request) {
        \Log::info('Vonage SMS Delivery Receipt', $request->all());

        $messageId = $request->input('messageId') ?: $request->input('message-id');
        $dlr       = strtolower((string) $request->input('status'));

        if (!$messageId) return response()->json([], 200);

        $log = SmsLog::where('vonage_message_id', $messageId)->first();
        if (!$log) return response()->json([], 200);

        if ($dlr === 'delivered') {
            $new = 'delivered';
        } elseif (in_array($dlr, ['failed', 'rejected', 'expired', 'undeliverable', 'unknown'], true)) {
            $new = 'failed';
        } else {
            // accepted / buffered -> abhi 'sent' hi rehne do
            return response()->json([], 200);
        }

        if ($log->status === 'delivered') {
            return response()->json([], 200); // delivered ko downgrade nahi karte
        }

        $log->status = $new;
        $log->save();

        $this->notifySmsActivity($log, 'status');

        return response()->json([], 200);
    }

    // --- 4. Generate Voice JWT Token for React NexmoClient ---
    // --- 4. Generate Voice JWT Token for React NexmoClient ---
   public function getVoiceToken() {
    try {
        $applicationId = config('services.vonage.application_id');
        $privateKeyPath = base_path(config('services.vonage.private_key'));

        \Log::info('Vonage Token Generation Started', [
            'application_id' => $applicationId,
            'private_key_path' => $privateKeyPath,
        ]);

        if (!$applicationId || !$privateKeyPath) {
            throw new \Exception('Vonage application_id or private_key settings are missing.');
        }

        if (!file_exists($privateKeyPath)) {
            \Log::error('Vonage private key file not found', ['path' => $privateKeyPath]);
            throw new \Exception('Private key file (.key) not found at path: ' . $privateKeyPath);
        }

        $privateKey = file_get_contents($privateKeyPath);

        $issuedAt = time();
        $expiry = $issuedAt + 7200;

        $payload = [
            'iat'  => $issuedAt,
            'exp'  => $expiry,
            'jti'  => bin2hex(random_bytes(16)),
            'application_id' => $applicationId,  // fix: iss ki jaga ye
            'sub'  => 'tgp_portal_user', 
            'acl'  => [
                'paths' => [
                    '/*/users/**'         => new \stdClass(),
                    '/*/conversations/**' => new \stdClass(),
                    '/*/sessions/**'      => new \stdClass(),
                    '/*/devices/**'       => new \stdClass(),
                    '/*/image/**'         => new \stdClass(),
                    '/*/media/**'         => new \stdClass(),
                    '/*/applications/**'  => new \stdClass(),   // 👈 add karein
                    '/*/push/**'          => new \stdClass(),   // 👈 add karein
                    '/*/knocking/**'      => new \stdClass(),
                    '/*/legs/**'          => new \stdClass(),    // 👈 YE MISSING THA — asal fix
                ]
            ]
        ];

        \Log::info('Vonage JWT Payload', ['payload' => $payload]);

        $header = ['alg' => 'RS256', 'typ' => 'JWT'];

        $base64UrlHeader = str_replace(['+', '/', '='], ['-', '_', ''], base64_encode(json_encode($header)));
        $base64UrlPayload = str_replace(['+', '/', '='], ['-', '_', ''], base64_encode(json_encode($payload)));

        $signature = '';
        $dataToSign = $base64UrlHeader . "." . $base64UrlPayload;

        if (!openssl_sign($dataToSign, $signature, $privateKey, OPENSSL_ALGO_SHA256)) {
            \Log::error('OpenSSL signing failed', ['openssl_error' => openssl_error_string()]);
            throw new \Exception('OpenSSL signing failed. Please check the private key.');
        }

        $base64UrlSignature = str_replace(['+', '/', '='], ['-', '_', ''], base64_encode($signature));
        $jwt = $dataToSign . "." . $base64UrlSignature;

        \Log::info('Vonage JWT Generated Successfully', ['jwt_preview' => substr($jwt, 0, 40) . '...']);

        return response()->json([
            'token' => $jwt
        ]);

    } catch (\Throwable $e) {
        \Log::error('Vonage Voice Token Generation Failed', [
            'error' => $e->getMessage(),
            'file'  => $e->getFile(),
            'line'  => $e->getLine(),
        ]);

        return response()->json([
            'status' => 'failed',
            'error'  => $e->getMessage(),
            'file'   => $e->getFile(),
            'line'   => $e->getLine()
        ], 500);
    }
    }

    public function createVonageUser(Request $request) {
        try {
            $applicationId = config('services.vonage.application_id');
            $privateKeyPath = base_path(config('services.vonage.private_key'));

            if (!$applicationId || !file_exists($privateKeyPath)) {
                throw new \Exception('Application ID or private key file is missing.');
            }

            $privateKey = file_get_contents($privateKeyPath);

            // --- Admin-level JWT banayein (sub ke bagair) ---
            $header = ['alg' => 'RS256', 'typ' => 'JWT'];
            $payload = [
                'iat' => time(),
                'exp' => time() + 3600,
                'jti' => bin2hex(random_bytes(16)),
                'application_id' => $applicationId,
            ];

            $base64UrlHeader = str_replace(['+', '/', '='], ['-', '_', ''], base64_encode(json_encode($header)));
            $base64UrlPayload = str_replace(['+', '/', '='], ['-', '_', ''], base64_encode(json_encode($payload)));
            $dataToSign = $base64UrlHeader . "." . $base64UrlPayload;

            openssl_sign($dataToSign, $signature, $privateKey, OPENSSL_ALGO_SHA256);
            $base64UrlSignature = str_replace(['+', '/', '='], ['-', '_', ''], base64_encode($signature));
            $adminJwt = $dataToSign . "." . $base64UrlSignature;

            \Log::info('Admin JWT Generated', ['jwt_preview' => substr($adminJwt, 0, 40) . '...']);

            // --- User Create Karne Ki Request ---
            $userName = $request->input('name', 'tgp_portal_user'); // default name

            $response = \Illuminate\Support\Facades\Http::withOptions([
                    'verify' => false,
                ])
                ->withToken($adminJwt)
                ->post('https://api.nexmo.com/v1/users', [
                    'name' => $userName,
                    'display_name' => 'TGP Portal User'
                ]);

            \Log::info('Vonage Create User Response', [
                'status' => $response->status(),
                'body'   => $response->json()
            ]);

            return response()->json([
                'status' => $response->status(),
                'body' => $response->json()
            ], $response->status());

        } catch (\Throwable $e) {
            \Log::error('Vonage User Creation Failed', [
                'error' => $e->getMessage(),
                'file'  => $e->getFile(),
                'line'  => $e->getLine()
            ]);

            return response()->json(['error' => $e->getMessage()], 500);
        }
    }


     public function voiceAnswerWebhook(Request $request)
    {
        \Log::info('Vonage Answer Webhook Hit', $request->all());

        $fromNumber       = $request->input('from');
        $toNumber         = $request->input('to');
        $conversationUuid = $request->input('conversation_uuid');

        $customDataRaw = $request->input('custom_data');
        $customData    = is_string($customDataRaw) ? json_decode($customDataRaw, true) : $customDataRaw;
        $agentUserId   = $customData['user_id'] ?? null;

        $toHttpsUrl = fn (string $path): string => $this->webhookUrl($path);

        // Virtual test phone: doosra Vonage number "client ka phone" ban kar jawab deta hai (sirf jab VONAGE_TEST_NUMBER set ho)
        $testNumber = preg_replace('/\D/', '', (string) config('services.vonage.test_number'));
        if ($testNumber !== '' && empty($customData['number']) && preg_replace('/\D/', '', (string) $toNumber) === $testNumber) {
            return response()->json(\App\Http\Controllers\Api\TestPhoneController::answerNcco());
        }

        // -------------------------------------------------------------
        // CASE 1: OUTBOUND CALL (React App -> External Phone Number)
        // -------------------------------------------------------------
        if (!empty($customData['number'])) {
            // Digits only; 10-digit US/CA number par country code 1 lagao
            // (warna 503xxxxxxx jaisa number El Salvador (+503) samjha jata hai).
            $destinationNumber = ltrim($this->normalizePhone($customData['number']), '+');

            \App\Models\CallLog::firstOrCreate(
                ['conversation_uuid' => $conversationUuid],
                [
                    'phone_number' => $destinationNumber,
                    'client_name'  => \App\Http\Controllers\Api\CallLogController::resolveClientName($destinationNumber),
                    'direction'    => 'outbound',
                    'status'       => 'started',
                    'started_at'   => now(),
                    'user_id'      => $agentUserId,
                ]
            );

            // ⚠️ Yahan $toNumber DESTINATION hota hai. Usay caller ID banane se from == to ho jata hai aur Vonage
            // call ko 403 "restricted" se foran reject kar deta hai (log: from=15419085782 to=15419085782).
            // Hamesha apna Vonage number caller ID rakho.
            $callerId = preg_replace('/\D/', '', (string) (config('services.vonage.voice_from') ?: '13159071112'));

            return response()->json([
                [
                    "action"   => "connect",
                    "from"     => $callerId,
                    // US carriers (T-Mobile etc.) call ko 0.3s me khud "answer" kar dete hain jab voicemail chalta hai.
                    // Machine detection se pata chalta hai ke jawab insaan ne diya ya voicemail ne.
                    "advancedMachineDetection" => ["behavior" => "continue", "mode" => "default", "beepTimeout" => 45], // beepTimeout 30-120 zaroori (missing hone par Vonage call reject kar deta hai)
                    "endpoint" => [
                        [
                            "type"   => "phone",
                            "number" => $destinationNumber,
                        ],
                    ],
                ],
            ]);
        }

        // -------------------------------------------------------------
        // CASE 2: INBOUND CALL (Customer Phone -> React App Portal)
        // -------------------------------------------------------------
        \App\Models\CallLog::firstOrCreate(
            ['conversation_uuid' => $conversationUuid],
            [
                'phone_number' => $fromNumber,
                'client_name'  => \App\Http\Controllers\Api\CallLogController::resolveClientName($fromNumber),
                'direction'    => 'inbound',
                'status'       => 'started',
                'started_at'   => now(),
                'is_seen'      => false,
            ]
        );

        // Connect ke baad "notify" step: connect khatam hote hi (portal ne decline kiya / 20s me answer nahi hua /
        // agent ne call utha kar baat ki) Vonage hamare after-connect webhook ko hit karta hai aur jo NCCO wahan se
        // wapas aata hai wohi agla step hota hai. Is tarah voicemail sirf tab chalta hai jab agent ne call answer nahi ki.
        $afterConnectUrl = $toHttpsUrl('/api/communications/vonage/after-connect');

        $connectAction = [
            "action"   => "connect",
            "from"     => $fromNumber,
            "timeout"  => 20, // asli parameter 'timeout' hai (default 60). "ringTimeout" Vonage ignore karta tha.
            "endpoint" => [
                [
                    "type" => "app",
                    "user" => "tgp_portal_user",
                ],
            ],
        ];

        $ringbackTone = config('services.vonage.ringback_tone_url');
        if (!empty($ringbackTone)) {
            if ($this->isPublicHttps($ringbackTone) && $this->ringbackUsable($ringbackTone)) {
                $connectAction['ringbackTone'] = $ringbackTone;
            } else {
                // Kharab / 404 ringback file se Vonage ka connect step atak sakta hai (call bas ring hoti rehti hai)
                \Log::warning('Vonage: ringback_tone_url unusable (not public https, or file not reachable as audio) - skipping', ['url' => $ringbackTone]);
            }
        }

        $ncco = [
            $connectAction,
            [
                "action"   => "notify",
                "payload"  => ["conversation_uuid" => $conversationUuid, "step" => "after_connect"],
                "eventUrl" => [$afterConnectUrl],
                "eventMethod" => "POST",
            ],
        ];

        \Log::info('Vonage Answer NCCO (inbound)', ['ncco' => $ncco]);

        return response()->json($ncco);
    }

    public function voiceEventWebhook(Request $request)
    {
        $data = $request->all();
        \Log::info('Vonage Event Webhook', $data);

        $status           = strtolower(trim((string) ($data['status'] ?? '')));
        $conversationUuid = $data['conversation_uuid'] ?? null;
        $direction        = strtolower(trim((string) ($data['direction'] ?? '')));
        $to               = (string) ($data['to'] ?? '');
        $from             = (string) ($data['from'] ?? '');

        // Machine detection result (outbound): jawab voicemail ne diya -> "Answered" na dikhao
        $subState = strtolower(trim((string) ($data['sub_state'] ?? '')));
        $amdType  = strtolower(trim((string) ($data['type'] ?? '')));
        if ($conversationUuid && $status === 'human') {
            \Illuminate\Support\Facades\Cache::put("amd_human_{$conversationUuid}", 1, 600);
            return response()->json([], 200);
        }
        if ($conversationUuid && ($status === 'machine' || $amdType === 'machine' || $subState === 'beep_start')) {
            \Illuminate\Support\Facades\Cache::put("amd_machine_{$conversationUuid}", 1, 600);
            if ($subState === 'beep_start') {
                \Illuminate\Support\Facades\Cache::put("amd_beep_{$conversationUuid}", 1, 600);
                // Remember when the beep happened, so we can tell if staff spoke into the voicemail afterwards
                \Illuminate\Support\Facades\Cache::put("amd_beep_at_{$conversationUuid}", time(), 600);
            }
            $mLog = \App\Models\CallLog::where('conversation_uuid', $conversationUuid)->first();
            if ($mLog && $mLog->direction === 'outbound' && $mLog->status !== 'voicemail') {
                $mLog->answered_at = null;
                $mLog->status      = 'no-answer';
                $mLog->save();
            }
            return response()->json([], 200);
        }

        if (!$conversationUuid || !$status) {
            return response()->json([], 200);
        }

        $endStates = [
            'completed', 'busy', 'cancelled', 'canceled',
            'timeout', 'rejected', 'failed',
            'no_answer', 'no-answer', 'unanswered', 'declined'
        ];
        $liveStates = ['ringing', 'started', 'answered', 'connected', 'active'];

        $log = \App\Models\CallLog::where('conversation_uuid', $conversationUuid)->first();

        if ($log) {
            $isAgentAppLeg = ($to === 'tgp_portal_user' || $from === 'tgp_portal_user');

            if ($log->direction === 'outbound') {
                if (!$isAgentAppLeg && $direction === 'outbound') {
                    if ($status === 'answered' && !$log->answered_at && !\Illuminate\Support\Facades\Cache::has("amd_machine_{$conversationUuid}")) {
                        $log->answered_at = now();
                        $log->status      = 'answered';
                        $log->is_seen     = true;
                    } elseif (in_array($status, $endStates, true)) {
                        $log->ended_at = $log->ended_at ?? now();

                        if ($log->answered_at) {
                            $log->status   = 'completed';
                            $log->duration = (int) abs($log->answered_at->diffInSeconds($log->ended_at));
                        } else {
                            $log->duration = 0;
                            $log->status   = in_array($status, ['rejected', 'declined', 'busy'], true)
                                ? 'rejected'
                                : 'no-answer';
                        }
                    } elseif (!in_array($log->status, ['answered', 'completed', 'rejected', 'no-answer'], true)) {
                        $log->status = $status;
                    }
                    $log->save();

                    // Call ended after the voicemail beep and no typed message was played:
                    // staff spoke into the voicemail themselves, so show it in the call log.
                    if (in_array($status, $endStates, true) && empty($log->vm_sent_at)) {
                        $beepAt = \Illuminate\Support\Facades\Cache::get("amd_beep_at_{$conversationUuid}");
                        if ($beepAt && (time() - (int) $beepAt) >= 4) {
                            $this->markVoicemailSent($conversationUuid, null, 'Live voice message (spoken by staff)');
                        }
                    }
                } elseif (in_array($status, $endStates, true) && !$log->answered_at && in_array($log->status, ['started', 'ringing'], true)) {
                    $log->ended_at = $log->ended_at ?? now();
                    $log->status   = 'cancelled';
                    $log->save();
                }
            } else {
                // INBOUND CALL
                if ($log->status !== 'voicemail' && empty($log->voicemail_url)) {
                    if ($isAgentAppLeg && $status === 'answered' && !$log->answered_at) {
                        $log->answered_at = now();
                        $log->status      = 'answered';
                        $log->is_seen     = true;
                    } elseif (in_array($status, $endStates, true) && !$isAgentAppLeg) {
                        $log->ended_at = $log->ended_at ?? now();

                        if ($log->answered_at) {
                            $log->status   = 'completed';
                            $log->duration = (int) abs($log->answered_at->diffInSeconds($log->ended_at));
                        } else {
                            $log->duration = 0;
                            $log->status   = 'missed';
                            $log->is_seen  = false;
                        }
                    } elseif (!$isAgentAppLeg && !$log->answered_at && in_array($status, ['started', 'ringing'], true)) {
                        $log->status = $status;
                    }
                    $log->save();
                }
            }
        }

        if (in_array($status, $endStates, true) || in_array($status, $liveStates, true)) {
            try {
                event(new \App\Events\VonageCallEvent(
                    $conversationUuid,
                    $status,
                    $direction,
                    $log->client_name ?? null,
                    $log->phone_number ?? null
                ));
                \Log::info("Broadcasted Call Status Event for Conversation: {$conversationUuid} with status: {$status} (direction: {$direction})");
            } catch (\Throwable $e) {
                \Log::warning("Broadcast skipped (Pusher error): " . $e->getMessage());
            }
        }

        return response()->json([], 200);
    }



    // Vonage ko sirf PUBLIC https URL chahiye. Request ke host se banne wala url() local/proxy setup me
    // http://localhost... ban sakta hai, jise Vonage reject kar deta hai (call ring hoti rehti hai, voicemail nahi aata).
    // .env me VONAGE_WEBHOOK_BASE_URL=https://your-public-domain.com  set karein.
    private function webhookUrl(string $path): string
    {
        $base = rtrim((string) config('services.vonage.webhook_base_url'), '/');
        $url  = $base !== '' ? $base . '/' . ltrim($path, '/') : url($path);

        if (str_starts_with($url, 'http://') && !$this->isLocalUrl($url)) {
            $url = 'https://' . substr($url, 7);
        }
        return $url;
    }

    private function isLocalUrl(string $url): bool
    {
        return (bool) preg_match('#^https?://(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|[^/]*\.(test|local|localhost))([:/]|$)#i', $url);
    }

    private function isPublicHttps(string $url): bool
    {
        return str_starts_with($url, 'https://') && !$this->isLocalUrl($url);
    }

    // Ringback file sach me audio ki tarah download hoti hai? (10 min cache, answer webhook ko slow nahi karta)
    private function ringbackUsable(string $url): bool
    {
        return (bool) \Illuminate\Support\Facades\Cache::remember('ringback_ok_' . md5($url), 600, function () use ($url) {
            try {
                $r  = Http::timeout(2)->withOptions(['verify' => false])->withHeaders(['Range' => 'bytes=0-1'])->get($url);
                $ct = strtolower((string) $r->header('Content-Type'));
                return $r->successful() && (str_contains($ct, 'audio') || str_contains($ct, 'octet-stream'));
            } catch (\Throwable $e) {
                return false;
            }
        });
    }

    // 1. Helper: Admin JWT generate karne ke liye (recording download & voicemail drop ke liye)
    private function generateAdminJwt(): string
    {
        $applicationId  = config('services.vonage.application_id');
        $privateKeyPath = base_path(config('services.vonage.private_key'));
        $privateKey     = file_get_contents($privateKeyPath);

        $header  = ['alg' => 'RS256', 'typ' => 'JWT'];
        $payload = [
            'iat'            => time(),
            'exp'            => time() + 3600,
            'jti'            => bin2hex(random_bytes(16)),
            'application_id' => $applicationId,
        ];

        $b64Header  = str_replace(['+', '/', '='], ['-', '_', ''], base64_encode(json_encode($header)));
        $b64Payload = str_replace(['+', '/', '='], ['-', '_', ''], base64_encode(json_encode($payload)));
        $dataToSign = $b64Header . '.' . $b64Payload;

        openssl_sign($dataToSign, $signature, $privateKey, OPENSSL_ALGO_SHA256);
        $b64Sig = str_replace(['+', '/', '='], ['-', '_', ''], base64_encode($signature));

        return $dataToSign . '.' . $b64Sig;
    }

    // US-style voicemail: greeting (US English voice) -> beep -> record
    private function voicemailNcco(): array
    {
        $recordingUrl = $this->webhookUrl('/api/communications/vonage/recording');

        return [
            [
                "action"    => "talk",
                "text"      => "Sorry, we are unable to take your call right now. Please leave a message after the beep, and we will return your call as soon as possible.",
                "language"  => "en-US",
                "voiceName" => "Joanna",
            ],
            [
                "action"       => "record",
                "beepStart"    => true,
                "endOnKey"     => "#",
                "timeOut"      => 180, // caller khud cut kare (normal phone voicemail ki tarah); auto-cut sirf 3 min par
                "format"       => "mp3",
                "eventMethod"  => "POST",
                "eventUrl"     => [$recordingUrl],
            ],
        ];
    }

    // 2. Connect khatam hone ke baad Vonage yahan aata hai (NCCO "notify" step).
    //    - Agent ne call answer ki thi  -> [] (call normal khatam)
    //    - Decline / 20s no answer / app offline -> voicemail NCCO (greeting + beep + record)
    public function voiceAfterConnect(Request $request)
    {
        \Log::info('Vonage After-Connect Hit', $request->all());

        $conversationUuid = $request->input('conversation_uuid') ?: data_get($request->input('payload'), 'conversation_uuid');

        $log = $conversationUuid
            ? \App\Models\CallLog::where('conversation_uuid', $conversationUuid)->first()
            : null;

        // Agent se baat ho chuki hai -> voicemail nahi
        if ($log && $log->answered_at) {
            return response()->json([], 200);
        }

        // Voicemail pehle hi start/complete ho chuka ho to dobara greeting restart na ho
        if ($log && ($log->status === 'voicemail' || !empty($log->voicemail_url))) {
            return response()->json([], 200);
        }
        if ($conversationUuid && !\Illuminate\Support\Facades\Cache::add("vm_started_{$conversationUuid}", 1, 120)) {
            return response()->json([], 200);
        }

        if ($conversationUuid) {
            \App\Models\CallLog::where('conversation_uuid', $conversationUuid)
                ->whereNull('answered_at')
                ->where('status', '!=', 'voicemail')
                ->update([
                    'status'   => 'missed',
                    'is_seen'  => false,
                    'ended_at' => now(),
                    'duration' => 0,
                ]);
        }

        $ncco = $this->voicemailNcco();
        \Log::info('Vonage After-Connect -> voicemail NCCO', ['conversation_uuid' => $conversationUuid]);

        return response()->json($ncco, 200);
    }

    // Purana synchronous eventUrl endpoint (ab NCCO use nahi karta). Safe default: kuch na badlo.
    public function voiceConnectFallback(Request $request)
    {
        \Log::info('Vonage Connect Fallback Hit (legacy)', $request->all());
        return response()->json([], 200);
    }

    public function voiceRecordingWebhook(Request $request)
    {
        \Log::info('Vonage Voicemail Recording Received', $request->all());

        $conversationUuid = $request->input('conversation_uuid');
        $recordingUrl     = $request->input('recording_url');
        $startTime        = $request->input('start_time');
        $endTime          = $request->input('end_time');

        if (!$conversationUuid || !$recordingUrl) {
            return response()->json([], 200);
        }

        $duration = null;
        if ($startTime && $endTime) {
            $duration = (int) abs(\Carbon\Carbon::parse($endTime)->diffInSeconds(\Carbon\Carbon::parse($startTime)));
        }

        $log = \App\Models\CallLog::where('conversation_uuid', $conversationUuid)->first();
        if ($log) {
            $log->voicemail_url      = $recordingUrl;
            $log->voicemail_duration = $duration;
            $log->status             = 'voicemail';
            $log->is_seen            = false;
            $log->ended_at           = $log->ended_at ?? now();
            $log->save();
        }

        return response()->json([], 200);
    }

    // 4. Audio Proxy: Vonage recording URLs ko JWT chahiye hota hai, direct <audio> mein 401 aata hai
    public function streamVoicemail($id)
    {
        $log = \App\Models\CallLog::findOrFail($id);

        if (!$log->voicemail_url) {
            return response()->json(['error' => 'No voicemail found'], 404);
        }

        $jwt = $this->generateAdminJwt();

        $response = Http::withOptions(['verify' => false])
            ->withToken($jwt)
            ->get($log->voicemail_url);

        if (!$response->successful()) {
            return response()->json(['error' => 'Failed to fetch voicemail audio'], 502);
        }

        return response($response->body(), 200)
            ->header('Content-Type', 'audio/mpeg');
    }

    // Call log me "voicemail bheja gaya" + message ka text save karo (migration na chali ho to chupchap skip)
    private function markVoicemailSent(?string $conversationUuid, ?string $phone, string $message): void
    {
        try {
            $table = (new \App\Models\CallLog)->getTable();
            $query = \Illuminate\Support\Facades\DB::table($table)->where('direction', 'outbound');

            if ($conversationUuid) {
                $query->where('conversation_uuid', $conversationUuid);
            } elseif ($phone) {
                $last10 = substr(preg_replace('/\D/', '', $phone), -10);
                $id = \Illuminate\Support\Facades\DB::table($table)
                    ->where('direction', 'outbound')
                    ->where('phone_number', 'like', '%' . $last10)
                    ->orderByDesc('id')
                    ->value('id');
                if (!$id) return;
                $query = \Illuminate\Support\Facades\DB::table($table)->where('id', $id);
            } else {
                return;
            }

            $query->update(['vm_sent_at' => now(), 'vm_sent_message' => $message]);
        } catch (\Throwable $e) {
            \Log::warning('markVoicemailSent skipped: ' . $e->getMessage());
        }
    }

    // Armed voicemail drop (beep ka intezar) cancel
    public function cancelVoicemailDrop(Request $request)
    {
        $armId = (string) $request->input('arm_id');
        if ($armId !== '') {
            \Illuminate\Support\Facades\Cache::put("vm_cancel_{$armId}", 1, 300);
        }
        return response()->json(['success' => true]);
    }

    // 5. Outbound Voicemail Drop
    //
    // Mode A (live call): call abhi connected hai (client ya uska carrier-voicemail utha chuka hai)
    //   -> client wali PSTN leg dhoondh kar us par message play karta hai.
    //   (Pehle app-leg ka uuid use hota tha, is liye message client tak nahi pohanchta tha.)
    //
    // Mode B (call khatam ho chuki, client ne cut/decline kiya): sirf `phone` aata hai
    //   -> naya outbound call bana kar message play karta hai (best effort).
    public function dropOutboundVoicemail(Request $request)
    {
        $request->validate([
            'call_uuid'         => 'nullable|string',
            'conversation_uuid' => 'nullable|string',
            'phone'             => 'nullable|string',
            'message'           => 'nullable|string|max:500',
            'arm_id'            => 'nullable|string|max:100',
        ]);

        $message = $request->input('message')
            ?: "Hello, this is a message from The Glass People. We tried reaching you regarding your inquiry. Please call us back at your earliest convenience. Thank you.";

        $wordCount        = max(1, str_word_count($message));
        $estimatedSeconds = (int) ceil($wordCount * 0.45) + 3;

        try {
            $jwt = $this->generateAdminJwt();
            $conversationUuid = $request->input('conversation_uuid');
            $callUuid         = $request->input('call_uuid');

            // ---------------- MODE A: live call ----------------
            if ($conversationUuid || $callUuid) {
                $phoneLegUuid = null;

                if ($conversationUuid) {
                    $legsRes = Http::withOptions(['verify' => false])
                        ->withToken($jwt)
                        ->get('https://api.nexmo.com/v1/calls', ['conversation_uuid' => $conversationUuid]);

                    if ($legsRes->successful()) {
                        foreach (($legsRes->json('_embedded.calls') ?? []) as $leg) {
                            $isPhoneLeg = (($leg['to']['type'] ?? '') === 'phone');
                            $isLive     = in_array(strtolower((string) ($leg['status'] ?? '')), ['started', 'ringing', 'answered'], true);
                            if ($isPhoneLeg && $isLive && !empty($leg['uuid'])) {
                                $phoneLegUuid = $leg['uuid'];
                                break;
                            }
                        }
                    }
                }

                $targetUuid = $phoneLegUuid ?: $callUuid;
                if (!$targetUuid) {
                    return response()->json(['success' => false, 'message' => 'Live call leg not found'], 422);
                }

                // Normal phone jaisa behavior: client ke voicemail ki greeting poori hone do, BEEP ke baad hi message chalao.
                //  - beep aa chuka hai            -> foran
                //  - voicemail detect hua, beep nahi -> beep ka intezar (max ~40s)
                //  - kuch detect nahi hua         -> ~10s detection ka intezar, phir (insaan maan kar) chalao
                //  - insaan detect hua            -> foran
                if ($conversationUuid) {
                    @set_time_limit(70);
                    $cache   = \Illuminate\Support\Facades\Cache::getFacadeRoot();
                    $started = microtime(true);
                    while (true) {
                        $waited = microtime(true) - $started;
                        $armId = $request->input('arm_id');
                        if ($armId && $cache->has("vm_cancel_{$armId}")) {
                            return response()->json(['success' => true, 'cancelled' => true]);
                        }
                        if ($cache->has("amd_beep_{$conversationUuid}") || $cache->has("amd_human_{$conversationUuid}")) break;
                        $isMachine = $cache->has("amd_machine_{$conversationUuid}");
                        if ($isMachine && $waited >= 40) break;
                        if (!$isMachine && $waited >= 10) break;
                        usleep(300000);
                    }
                    // Beep ke fauran baad message na shuru ho: 1s ka chhota pause
                    $ssml = '<speak><break time="1s"/>' . htmlspecialchars($message, ENT_XML1) . '</speak>';
                } else {
                    $ssml = $message;
                }

                // 1) Phone leg ko naye NCCO par transfer: US voice (Joanna) support karta hai aur message khatam hote hi call khud end.
                $response = Http::withOptions(['verify' => false])
                    ->withToken($jwt)
                    ->put("https://api.nexmo.com/v1/calls/{$targetUuid}", [
                        'action'      => 'transfer',
                        'destination' => [
                            'type' => 'ncco',
                            'ncco' => [
                                ['action' => 'talk', 'text' => $ssml, 'language' => 'en-US', 'voiceName' => 'Joanna'],
                            ],
                        ],
                    ]);
                \Log::info('Voicemail drop (live transfer) response', ['leg' => $targetUuid, 'status' => $response->status(), 'body' => $response->body()]);

                // 2) Fallback: seedha /talk
                if (!$response->successful()) {
                    $response = Http::withOptions(['verify' => false])
                        ->withToken($jwt)
                        ->put("https://api.nexmo.com/v1/calls/{$targetUuid}/talk", [
                            'text'     => $message,
                            'language' => 'en-US',
                            'style'    => 0,
                            'loop'     => 1,
                        ]);
                    \Log::info('Voicemail drop (live talk) response', ['leg' => $targetUuid, 'status' => $response->status(), 'body' => $response->body()]);
                }

                // Voicemail drop ka matlab hai insaan ne call nahi uthayi (carrier voicemail ne uthayi) -> log "No answer" karo.
                // (Machine detection event aane se pehle drop ho jaye to bhi log sahi rahe.)
                if ($response->successful() && $conversationUuid) {
                    $this->markVoicemailSent($conversationUuid, null, $message);
                    \Illuminate\Support\Facades\Cache::put("amd_machine_{$conversationUuid}", 1, 600);
                    \App\Models\CallLog::where('conversation_uuid', $conversationUuid)
                        ->where('direction', 'outbound')
                        ->where('status', '!=', 'voicemail')
                        ->update([
                            'answered_at' => null,
                            'status'      => 'no-answer',
                            'ended_at'    => now(),
                            'duration'    => 0,
                        ]);
                }

                return response()->json([
                    'success'           => $response->successful(),
                    'mode'              => 'live',
                    'estimated_seconds' => $estimatedSeconds,
                    'waited_seconds'    => isset($started) ? (int) round(microtime(true) - $started) : 0,
                    'data'              => $response->json(),
                    'message'           => $response->successful() ? 'ok' : ($response->json('title') ?? $response->json('detail') ?? 'Vonage rejected the request'),
                ], $response->successful() ? 200 : 502);
            }

            // ---------------- MODE B: naya call (client ne cut kar diya tha) ----------------
            if ($request->filled('phone')) {
                $digits = preg_replace('/\D/', '', $request->input('phone'));
                $from   = config('services.vonage.voice_from') ?: '13159071112';

                // Advanced Machine Detection (detect_beep): NCCO tab shuru hota hai jab carrier voicemail
                // ki greeting khatam ho kar beep aa jaye (ya insaan utha le). Beep se pehle message nahi chalta.
                $response = Http::withOptions(['verify' => false])
                    ->withToken($jwt)
                    ->post('https://api.nexmo.com/v1/calls', [
                        'to'   => [['type' => 'phone', 'number' => $digits]],
                        'from' => ['type' => 'phone', 'number' => preg_replace('/\D/', '', $from)],
                        'ringing_timer' => 40,
                        'length_timer'  => 120,
                        'advanced_machine_detection' => [
                            'behavior'     => 'continue',
                            'mode'         => 'detect_beep',
                            'beep_timeout' => 45,
                        ],
                        'ncco' => [
                            ['action' => 'talk', 'text' => $message, 'language' => 'en-US', 'voiceName' => 'Joanna'],
                        ],
                    ]);

                if ($response->successful()) {
                    $this->markVoicemailSent(null, $digits, $message);
                }

                \Log::info('Voicemail drop (new call) response', [
                    'status' => $response->status(),
                    'body'   => $response->json(),
                ]);

                return response()->json([
                    'success'           => $response->successful(),
                    'mode'              => 'new_call',
                    'estimated_seconds' => $estimatedSeconds + 45,
                    'data'              => $response->json(),
                ], $response->successful() ? 200 : 502);
            }

            return response()->json(['success' => false, 'message' => 'One of call_uuid, conversation_uuid or phone is required'], 422);

        } catch (\Throwable $e) {
            \Log::error('Voicemail drop failed: ' . $e->getMessage());
            return response()->json(['success' => false, 'message' => $e->getMessage()], 500);
        }
    }
}