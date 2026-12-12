<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use App\Models\GJob;
use App\Models\JobChat;
use App\Models\JobActivity;
use Illuminate\Support\Facades\Log;

class JobChatController extends Controller
{
    /**
     * Is user admin hai?
     */
    private function isAdmin($user): bool
    {
        if (!$user) return false;
        $roleName = is_object($user->role) ? $user->role->name : $user->role;
        return strtolower((string) $roleName) === 'admin';
    }

    /**
     * Kya ye user is job par assigned glazier hai? (pivot `glaziers` ya purana `glazier_id` column)
     */
    private function isAssignedGlazier(GJob $job, $user): bool
    {
        if (!$user) return false;
        if ((int) $job->glazier_id === (int) $user->id) return true;
        return $job->glaziers()->where('users.id', $user->id)->exists();
    }

    /**
     * Har job par har glazier ka apna ek thread hota hai (job_chats.glazier_id).
     *
     * - Admin: jis glazier ka thread kholna hai uski id frontend `glazier_id` mein bhejta hai.
     * - Glazier: hamesha APNA thread — frontend kuch bheje ya na bheje, id khud yahan set hoti hai.
     *
     * Pehle glazier ki taraf se glazier_id nahi jati thi, is liye uske messages NULL thread mein
     * save hote the aur admin (jo glazier_id wala thread dekhta hai) ko nazar nahi aate the — aur ulta bhi.
     */
    private function resolveThreadGlazierId(Request $request, GJob $job): ?int
    {
        $user = auth()->user();

        if (!$this->isAdmin($user) && $this->isAssignedGlazier($job, $user)) {
            return (int) $user->id;
        }

        $id = $request->input('glazier_id', $request->query('glazier_id'));
        return $id ? (int) $id : null;
    }

    public function getConversations()
    {
        $user = auth()->user();
        $userId = $user->id;

        \App\Models\UserNotification::where('user_id', $userId)
            ->where('type', 'chat_message')
            ->delete();

        $query = GJob::with(['glaziers', 'lead:id,client_name,lead_number', 'glazier:id,name']);

        if (!$this->isAdmin($user)) {
            // Brackets zaroori hain taake orWhere baqi conditions ko na tor de
            $query->where(function ($q) use ($userId) {
                $q->whereHas('glaziers', function ($sq) use ($userId) {
                    $sq->where('users.id', $userId);
                })->orWhere('glazier_id', $userId);
            });
        }

        $jobs = $query->get();
        $formatted = collect();

        foreach ($jobs as $job) {
            $glaziersList = $job->glaziers->isNotEmpty() ? $job->glaziers : ($job->glazier ? collect([$job->glazier]) : collect());

            // Agar koi glazier assigned nahi hai, toh is job ko skip kar dein
            if ($glaziersList->isEmpty()) {
                continue;
            }

            // Glazier ko sirf apna thread dikhe, doosre glaziers ke nahi
            if (!$this->isAdmin($user)) {
                $glaziersList = $glaziersList->where('id', $userId);
            }

            foreach ($glaziersList as $glz) {
                $lastMessage = $this->threadQuery($job, $glz->id)->latest()->first();

                $formatted->push([
                    'id' => $job->id,
                    'glazier_id' => $glz->id,
                    'display_name' => $glz->name,
                    'lead' => [
                        'id' => $job->lead->id ?? null,
                        'customer_name' => ($job->lead->client_name ?? 'Customer') . " [{$glz->name}]",
                        'lead_number' => $job->lead->lead_number ?? 'N/A',
                    ],
                    'last_msg' => $lastMessage ? $lastMessage->message : 'No messages yet. Start chat!',
                    'last_msg_at' => $lastMessage ? $lastMessage->created_at : $job->created_at,
                ]);
            }
        }

        $sorted = $formatted->sortByDesc('last_msg_at')->values();

        return response()->json([
            'success' => true,
            'data' => $sorted
        ]);
    }

    /**
     * Ek glazier ke thread ki query.
     * Purane messages jo glazier ne bheje the aur galti se glazier_id NULL ke saath save hue,
     * woh bhi isi thread mein dikhenge (sender = wahi glazier).
     */
    private function threadQuery(GJob $job, ?int $glazierId)
    {
        $query = $job->chats();

        if ($glazierId) {
            $query->where(function ($q) use ($glazierId) {
                $q->where('glazier_id', $glazierId)
                  ->orWhere(function ($legacy) use ($glazierId) {
                      $legacy->whereNull('glazier_id')->where('sender_id', $glazierId);
                  });
            });
        } else {
            $query->whereNull('glazier_id');
        }

        return $query;
    }

    public function index(Request $request, GJob $job)
    {
        $glazierId = $this->resolveThreadGlazierId($request, $job);

        $chats = $this->threadQuery($job, $glazierId)
            ->with('sender')
            ->orderBy('created_at', 'asc')
            ->get();

        return response()->json([
            'success' => true,
            'job_id' => $job->id,
            'glazier_id' => $glazierId,
            'chats' => $chats,
            'current_user_id' => auth()->id()
        ]);
    }

    public function store(Request $request, GJob $job)
    {
        $request->validate([
            'message' => 'nullable|string|max:2000',
            'attachment' => 'nullable|file|mimes:jpg,jpeg,png,pdf|max:10240',
            'glazier_id' => 'nullable|exists:users,id'
        ]);

        if (!$request->filled('message') && !$request->hasFile('attachment')) {
            return response()->json(['message' => 'Message or attachment is required.'], 422);
        }

        $user = auth()->user();
        $attachmentPath = null;
        $glazierId = $this->resolveThreadGlazierId($request, $job);

        if ($request->hasFile('attachment')) {
            $attachmentPath = $request->file('attachment')->store('job-media', 'public');

            $job->media()->create([
                'created_by' => auth()->id(),
                'type' => $request->type ?? 'image',
                'file_path' => $attachmentPath,
            ]);
        }

        $chat = $job->chats()->create([
            'sender_id' => auth()->id(),
            'message' => $request->message,
            'attachment' => $attachmentPath,
            'glazier_id' => $glazierId,
        ]);

        JobActivity::create([
            'gjob_id' => $job->id,
            'user_id' => auth()->id(),
            'action' => 'Sent chat message' . ($attachmentPath ? ' with attachment' : '')
        ]);

        // Notification: admin -> us thread ka glazier; glazier -> lead banane wala (office)
        $receiverId = $this->isAdmin($user)
            ? ($glazierId ?? $job->glazier_id)
            : ($job->lead->created_by ?? null);

        if ($receiverId && (int) $receiverId !== (int) $user->id) {
            \App\Models\UserNotification::create([
                'title' => 'New Message - ' . $job->job_number,
                'msg' => "{$user->name} sent a new message: " . \Str::limit($chat->message ?: 'Attachment', 50),
                'type' => 'chat_message',
                'user_id' => $receiverId,
                'from_user_id' => auth()->id(),
                'read_at' => null,
            ]);
        }

        return response()->json([
            'message' => 'Message sent successfully',
            'chat' => $chat->load('sender')
        ], 201);
    }
}