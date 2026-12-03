<?php
// app/Events/SmsActivityUpdated.php
namespace App\Events;

use Illuminate\Broadcasting\Channel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

/**
 * SMS me kuch badla (naya incoming message ya delivery status).
 * Payload me message ka TEXT nahi bheja jata (channel public hai) —
 * frontend sirf signal milne par authenticated API se history dobara fetch karta hai.
 */
class SmsActivityUpdated implements ShouldBroadcastNow
{
    use Dispatchable, SerializesModels;

    public function __construct(
        public string $phoneLast10,
        public string $reason,          // 'incoming' | 'status'
        public int $messageId = 0,
        public string $status = ''
    ) {}

    public function broadcastOn(): array
    {
        return [new Channel('sms-activity')];
    }

    public function broadcastAs(): string
    {
        return 'SmsActivityUpdated';
    }

    public function broadcastWith(): array
    {
        return [
            'phone'      => $this->phoneLast10,
            'reason'     => $this->reason,
            'message_id' => $this->messageId,
            'status'     => $this->status,
        ];
    }
}