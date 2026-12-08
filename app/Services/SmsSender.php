<?php
// app/Services/SmsSender.php
namespace App\Services;

use App\Events\SmsActivityUpdated;
use App\Models\SmsLog;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Ek hi jagah se har SMS bhejne ke liye (automatic schedule/cancel SMS wagairah).
 *
 *  - Number normalize hota hai (10-digit US/CA number par country code 1 lagta hai).
 *  - Vonage ko delivery-receipt callback URL jata hai, is liye status baad me 'delivered' / 'failed' ban jata hai.
 *  - Rejected SMS bhi sms_logs me 'failed' ban kar save hota hai (pehle save hi nahi hota tha).
 *  - Portal ka chat panel realtime refresh hota hai.
 *
 * Kabhi exception throw nahi karta (caller ka kaam na ruke) — hamesha SmsLog return karta hai.
 */
class SmsSender
{
    // +<country><number>. 10 digit ho to US/CA (+1) maan lete hain.
    public static function normalizePhone(?string $raw): string
    {
        $digits = preg_replace('/\D/', '', (string) $raw);
        if (strlen($digits) === 10) {
            $digits = '1' . $digits;
        }
        return '+' . $digits;
    }

    public static function last10(?string $raw): string
    {
        $digits = preg_replace('/\D/', '', (string) $raw);
        return substr($digits, -10);
    }

    // Vonage ko sirf PUBLIC https URL chahiye. .env me VONAGE_WEBHOOK_BASE_URL=https://your-public-domain.com
    private static function webhookUrl(string $path): string
    {
        $base = rtrim((string) config('services.vonage.webhook_base_url'), '/');
        $url  = $base !== '' ? $base . '/' . ltrim($path, '/') : url($path);

        if (str_starts_with($url, 'http://') && !self::isLocalUrl($url)) {
            $url = 'https://' . substr($url, 7);
        }
        return $url;
    }

    private static function isLocalUrl(string $url): bool
    {
        return (bool) preg_match('#^https?://(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|[^/]*\.(test|local|localhost))([:/]|$)#i', $url);
    }

    private static function isPublicHttps(string $url): bool
    {
        return str_starts_with($url, 'https://') && !self::isLocalUrl($url);
    }

    public static function send(string $phone, string $text): SmsLog
    {
        $storedPhone = self::normalizePhone($phone);
        $toDigits    = ltrim($storedPhone, '+');

        $status    = 'failed';
        $messageId = null;

        try {
            if (!config('services.vonage.key') || !config('services.vonage.secret')) {
                throw new \Exception('Vonage API key or secret is missing in config/services.php or .env.');
            }

            $payload = [
                'api_key'    => config('services.vonage.key'),
                'api_secret' => config('services.vonage.secret'),
                'to'         => $toDigits,
                'from'       => config('services.vonage.sms_from') ?? 'Glazier',
                'text'       => $text,
            ];

            // Delivery receipt (delivered / failed) seedha hamare webhook par
            $dlrUrl = self::webhookUrl('/api/vonage/sms-status');
            if (self::isPublicHttps($dlrUrl)) {
                $payload['status-report-req'] = 1;
                $payload['callback']          = $dlrUrl;
            } else {
                Log::warning('SMS delivery receipt URL is not public https; set VONAGE_WEBHOOK_BASE_URL', ['url' => $dlrUrl]);
            }

            $response = Http::withOptions([
                'verify' => false,
                'curl'   => [
                    CURLOPT_SSL_VERIFYPEER => false,
                    CURLOPT_SSL_VERIFYHOST => false,
                ],
            ])->post('https://rest.nexmo.com/sms/json', $payload);

            if ($response->successful()) {
                $msg = $response->json('messages.0');

                if ($msg && (int) ($msg['status'] ?? -1) === 0) {
                    // 'sent' = Vonage ne accept kiya. Asli 'delivered' / 'failed' DLR webhook se aata hai.
                    $status    = 'sent';
                    $messageId = $msg['message-id'] ?? null;
                } else {
                    Log::error('Vonage SMS rejected: ' . ($msg['error-text'] ?? 'Unknown error'), ['to' => $toDigits]);
                }
            } else {
                Log::error('Vonage SMS HTTP error: ' . $response->status(), ['to' => $toDigits]);
            }
        } catch (\Throwable $e) {
            Log::error('SmsSender error: ' . $e->getMessage());
        }

        $log = SmsLog::create([
            'phone_number'      => $storedPhone,
            'type'              => 'outgoing',
            'text'              => $text,
            'vonage_message_id' => $messageId,
            'status'            => $status,
        ]);

        // Portal ka chat panel khula ho to foran refresh ho
        try {
            event(new SmsActivityUpdated(self::last10($storedPhone), 'status', (int) $log->id, $status));
        } catch (\Throwable $e) {
            Log::warning('SMS activity broadcast failed: ' . $e->getMessage());
        }

        return $log;
    }
}