<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    'google' => [
        'api_key' => env('GOOGLE_MAPS_API_KEY'),
    ],

    'vonage' => [
        'key' => env('VONAGE_KEY'),
        'secret' => env('VONAGE_SECRET'),
        'application_id' => env('VONAGE_APPLICATION_ID'),
        'private_key' => env('VONAGE_PRIVATE_KEY_PATH', 'storage/vonage_private.key'),
        'sms_from' => env('VONAGE_SMS_FROM', '13159071112'), 
        'ringback_tone_url' => env('VONAGE_RINGBACK_TONE_URL'),
        'webhook_base_url' => env('VONAGE_WEBHOOK_BASE_URL'),
        'webhook_secret' => env('VONAGE_WEBHOOK_SECRET'),
    ],


    'helcim' => [
        'key' => env('HELCIM_KEY'),
        'test_mode' => env('HELCIM_TEST_MODE', 0),
        'webhook_token' => env('HELCIM_WEBHOOK_TOKEN'),
    ],

    'quickbooks' => [
        'client_id' => env('QUICKBOOKS_CLIENT_ID'),
        'client_secret' => env('QUICKBOOKS_CLIENT_SECRET'),
        'redirect_uri' => env('QUICKBOOKS_REDIRECT_URI'),
        'environment' => env('QUICKBOOKS_ENVIRONMENT', 'Development'),
    ],

];
