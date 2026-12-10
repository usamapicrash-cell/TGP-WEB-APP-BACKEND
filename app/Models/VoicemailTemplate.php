<?php
// app/Models/VoicemailTemplate.php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class VoicemailTemplate extends Model
{
    // Table: glz_voicemail_templates (prefix is added automatically)
    protected $fillable = ['title', 'body', 'sort_order'];
}