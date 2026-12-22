<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Appointment extends Model
{
    protected $fillable = ['lead_id', 'title', 'type', 'date', 'time', 'end_time', 'status', 'description', 'icon', 'glazier_id'];

    public function lead() {
        return $this->belongsTo(Lead::class);
    }

    /**
     * Customer link ke liye random token (agar nahi bana to abhi bana do).
     */
    public function publicToken(): string
    {
        if (!$this->public_token) {
            $this->public_token = \Illuminate\Support\Str::random(40);
            $this->saveQuietly();
        }
        return $this->public_token;
    }

    public function glazier(): BelongsTo
    {
        return $this->belongsTo(User::class, 'glazier_id');
    }
}