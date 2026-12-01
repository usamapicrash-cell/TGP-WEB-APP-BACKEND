<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use App\Models\SmsLog;
use Illuminate\Support\Facades\Http;
use App\Events\SmsReceivedEvent;

class SmsCommunicationController extends Controller
{
    // Constructor ki ab koi zaroorat nahi kyunki hum direct HTTP call use kar rahe hain

    // --- Fetch History Endpoint ---
    public function getHistory(Request $request) {
        $request->validate(['phone' => 'required']);
        
        $logs = SmsLog::where('phone_number', $request->phone)
            ->orderBy('created_at', 'asc')
            ->get()
            ->map(function($log) {
                return [
                    'id' => $log->id,
                    'type' => $log->type,
                    'text' => $log->text,
                    'status' => $log->status,
                    'time' => $log->created_at->format('h:i A')
                ];
            });

        return response()->json(['messages' => $logs]);
    }

    // --- Send Outbound SMS Endpoint (Direct HTTP) ---
    public function sendSms(Request $request) {
        $request->validate([
            'to' => 'required',
            'message' => 'required'
        ]);

        try {
            // 1. Configuration Validation Check
            if (!config('services.vonage.key') || !config('services.vonage.secret')) {
                throw new \Exception('Vonage API Key ya Secret config/services.php ya .env me missing hai!');
            }

            // 2. HTTP Post with absolute verification bypass arrays
            $response = Http::withOptions([
                'verify' => false, // SSL full bypass
                'curl'   => [
                    CURLOPT_SSL_VERIFYPEER => false,
                    CURLOPT_SSL_VERIFYHOST => false,
                ]
            ])->post('https://rest.nexmo.com/sms/json', [
                'api_key'    => config('services.vonage.key'),
                'api_secret' => config('services.vonage.secret'),
                'to'         => $request->to,
                'from'       => config('services.vonage.sms_from') ?? 'Glazier',
                'text'       => $request->message
            ]);

            if ($response->successful()) {
                $resData = $response->json();
                $currentMessage = $resData['messages'][0] ?? null;

                if ($currentMessage && $currentMessage['status'] == 0) {
                    
                    // 3. Database Entry
                    $log = SmsLog::create([
                        'phone_number'      => $request->to,
                        'type'              => 'outgoing',
                        'text'              => $request->message,
                        'vonage_message_id' => $currentMessage['message-id'] ?? null,
                        'status'            => 'sent'
                    ]);

                    return response()->json([
                        'id' => $log->id,
                        'status' => $log->status,
                        'time' => $log->created_at->format('h:i A')
                    ]);
                } else {
                    $errorText = $currentMessage['error-text'] ?? 'Vonage SMS rejection error.';
                    throw new \Exception("Vonage API Error: " . $errorText);
                }
            }

            throw new \Exception("Vonage Gateway se connect nahi ho paya. HTTP Status: " . $response->status());

        } catch (\Throwable $e) {
            // React ko string structured error return hoga ab
            return response()->json([
                'status' => 'failed', 
                'error'  => $e->getMessage(),
                'file'   => $e->getFile(),
                'line'   => $e->getLine()
            ], 500);
        }
    }

    // --- Vonage Webhook for Incoming Customer Replies ---
    public function handleInboundWebhook(Request $request) {
        $from = $request->input('msisdn'); // Customer phone
        $text = $request->input('text');    // Customer message text
        $messageId = $request->input('messageId');

        if (!$from || !$text) return response()->json([], 200);

        // 1. Save to DB
        $log = SmsLog::create([
            'phone_number' => $from,
            'type' => 'incoming',
            'text' => $text,
            'vonage_message_id' => $messageId,
            'status' => 'unread'
        ]);

        // 2. Broadcast via Pusher/Websockets to React immediately
        $payload = [
            'id' => $log->id,
            'type' => 'incoming',
            'text' => $log->text,
            'status' => 'unread',
            'time' => $log->created_at->format('h:i A')
        ];
        
        broadcast(new SmsReceivedEvent($from, $payload))->toOthers();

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
            throw new \Exception('Vonage application_id ya private_key settings missing hain!');
        }

        if (!file_exists($privateKeyPath)) {
            \Log::error('Vonage private key file not found', ['path' => $privateKeyPath]);
            throw new \Exception('Private key file (.key) is path par nahi mili: ' . $privateKeyPath);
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
            throw new \Exception('OpenSSL signing failed! Private key check karein.');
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
                throw new \Exception('Application ID ya Private key file missing hai!');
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

        $fromNumber       = $request->input('from'); // Customer ka number (e.g. 15419085782)
        $toNumber         = $request->input('to');   // Vonage virtual number (13159071112)
        $conversationUuid = $request->input('conversation_uuid');

        $customDataRaw = $request->input('custom_data');
        $customData    = is_string($customDataRaw) ? json_decode($customDataRaw, true) : $customDataRaw;
        $agentUserId   = $customData['user_id'] ?? null;

        $toHttpsUrl = function (string $path): string {
            $url = url($path);
            if (str_starts_with($url, 'http://') && !str_contains($url, 'localhost') && !str_contains($url, '127.0.0.1')) {
                return 'https://' . substr($url, 7);
            }
            return $url;
        };

        // -------------------------------------------------------------
        // CASE 1: OUTBOUND CALL (React App -> External Phone Number)
        // -------------------------------------------------------------
        if (!empty($customData['number'])) {
            $destinationNumber = $customData['number'];

            \App\Models\CallLog::create([
                'conversation_uuid' => $conversationUuid,
                'phone_number'      => $destinationNumber,
                'client_name'       => \App\Http\Controllers\Api\CallLogController::resolveClientName($destinationNumber),
                'direction'         => 'outbound',
                'status'            => 'started',
                'started_at'        => now(),
                'user_id'           => $agentUserId,
            ]);

            $callerId = config('services.vonage.voice_from') ?: ($toNumber ?: '13159071112');

            return response()->json([
                [
                    "action"   => "connect",
                    "from"     => $callerId,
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

        $connectAction = [
            "action"      => "connect",
            "from"        => $fromNumber,
            "ringTimeout" => 20,
            "eventType"   => "synchronous",
            "eventMethod" => "POST",
            "eventUrl"    => [$toHttpsUrl('/api/communications/vonage/connect-fallback')],
            "endpoint"    => [
                [
                    "type" => "app",
                    "user" => "tgp_portal_user",
                ],
            ],
        ];

        $ringbackTone = config('services.vonage.ringback_tone_url');
        if (!empty($ringbackTone)) {
            $connectAction['ringbackTone'] = $ringbackTone;
        }

        $recordingUrl = $toHttpsUrl('/api/communications/vonage/recording');

        return response()->json([
            // 1. Pehle inbound leg answer hogi taake 20s timeout/reject par PSTN call drop na ho
            [
                "action"    => "talk",
                "text"      => "Please hold while we connect your call.",
                "voiceName" => "Amy",
            ],
            // 2. 20 seconds tak portal user ko ring karega
            $connectAction,
            // 3. Answer na ho ya portal se reject ho to voicemail chalega
            [
                "action"    => "talk",
                "text"      => "Sorry, no one is available to take your call right now. Please leave a message after the beep, and we will get back to you shortly.",
                "voiceName" => "Amy",
            ],
            [
                "action"       => "record",
                "beepStart"    => true,
                "endOnSilence" => 3,
                "endOnKey"     => "#",
                "timeOut"      => 60,
                "format"       => "mp3",
                "eventMethod"  => "POST",
                "eventUrl"     => [$recordingUrl],
            ],
        ]);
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
            // Check karein kya ye event agent ke apne browser leg (tgp_portal_user) ka hai
            $isAgentAppLeg = ($to === 'tgp_portal_user' || $from === 'tgp_portal_user');

            if ($log->direction === 'outbound') {
                // OUTBOUND CALL: Agent ke browser leg (direction=inbound, to=tgp_portal_user) par answered/completed ignore karein.
                // Sirf customer phone leg (direction=outbound) hi asal call status hai.
                if (!$isAgentAppLeg && $direction === 'outbound') {
                    if ($status === 'answered' && !$log->answered_at) {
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
                            // Customer ne cut/decline kiya ya ring timeout hua
                            $log->status = in_array($status, ['rejected', 'declined', 'busy'], true)
                                ? 'rejected'
                                : 'no-answer';
                        }
                    } elseif (!in_array($log->status, ['answered', 'completed', 'rejected', 'no-answer'], true)) {
                        $log->status = $status;
                    }

                    $log->save();
                }
            } else {
                // INBOUND CALL: Customer ne call ki hai
                if ($log->status !== 'voicemail' && empty($log->voicemail_url)) {
                    // Agent ne portal par call uthai (agent app leg answered)
                    if ($isAgentAppLeg && $status === 'answered' && !$log->answered_at) {
                        $log->answered_at = now();
                        $log->status      = 'answered';
                        $log->is_seen     = true;
                    } elseif (!$isAgentAppLeg && in_array($status, $endStates, true)) {
                        // Customer PSTN leg end hui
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

    // 2. Portal band ho ya 20s mein answer na ho -> Voicemail NCCO
    public function voiceConnectFallback(Request $request)
    {
        $status           = strtolower(trim((string) $request->input('status', '')));
        $conversationUuid = $request->input('conversation_uuid');

        \Log::info('Vonage Connect Fallback Hit', $request->all());

        $missedStates = [
            'timeout', 'failed', 'rejected', 'busy',
            'unanswered', 'no_answer', 'no-answer',
            'cancelled', 'canceled',
        ];

        if (!in_array($status, $missedStates, true)) {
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

        $recordingUrl = url('/api/communications/vonage/recording');
        if (str_starts_with($recordingUrl, 'http://') && !str_contains($recordingUrl, 'localhost') && !str_contains($recordingUrl, '127.0.0.1')) {
            $recordingUrl = 'https://' . substr($recordingUrl, 7);
        }

        return response()->json([
            [
                "action"    => "talk",
                "text"      => "Sorry, no one is available to take your call right now. Please leave a message after the beep, and we will get back to you shortly.",
                "voiceName" => "Amy",
            ],
            [
                "action"       => "record",
                "beepStart"    => true,
                "endOnSilence" => 3,
                "endOnKey"     => "#",
                "timeOut"      => 60,
                "format"       => "mp3",
                "eventMethod"  => "POST",
                "eventUrl"     => [$recordingUrl],
            ],
        ], 200);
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

    // 5. Outbound Voicemail Drop (Portal -> Client ke voicemail par 1-click message chhorna)
    public function dropOutboundVoicemail(Request $request)
    {
        $request->validate([
            'call_uuid' => 'required|string',
            'message'   => 'nullable|string'
        ]);

        $message = $request->input('message')
            ?? "Hello, this is a message from our team. We tried reaching you regarding your inquiry. Please call us back at your earliest convenience. Thank you.";

        $jwt = $this->generateAdminJwt();

        $response = Http::withOptions(['verify' => false])
            ->withToken($jwt)
            ->put("https://api.nexmo.com/v1/calls/{$request->call_uuid}/talk", [
                'text'       => $message,
                'voice_name' => 'Amy',
                'loop'       => 1
            ]);

        return response()->json([
            'success' => $response->successful(),
            'data'    => $response->json()
        ], $response->status());
    }
}