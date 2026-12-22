<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

class VerifyVonageWebhook
{
    public function handle(Request $request, Closure $next)
    {
        $secret = (string) config('services.vonage.webhook_secret');

        // Jab tak .env mein VONAGE_WEBHOOK_SECRET nahi lagaya, purani tarah sab allow (taake calls/SMS band na hon)
        if ($secret === '') {
            \Log::warning('VONAGE_WEBHOOK_SECRET is not set: Vonage webhooks are not protected yet');
            return $next($request);
        }

        if (!hash_equals($secret, (string) $request->query('k', ''))) {
            \Log::warning('Vonage webhook rejected (bad or missing k)', ['path' => $request->path()]);
            return response()->json(['message' => 'Forbidden'], 403);
        }

        return $next($request);
    }
}
