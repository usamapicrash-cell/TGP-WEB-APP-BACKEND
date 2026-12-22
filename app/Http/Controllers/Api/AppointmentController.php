<?php
namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use App\Models\Appointment;
use App\Models\Lead;
use App\Models\Email;
use App\Models\User;
use App\Mail\ScheduleConfirmationMail;
use App\Services\SmsSender;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Facades\Log; // Controller ke top par import zaroori hai
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;

class AppointmentController extends Controller
{
    /**
     * All appointment dates/times are entered and stored as Oregon Pacific wall-clock time.
     * This handles PST/PDT (daylight saving) automatically.
     */
    private const APPOINTMENT_TIMEZONE = 'America/Los_Angeles';

    /** Today's date (Y-m-d) in Oregon Pacific Time, regardless of the server timezone. */
    private function pacificToday(): string
    {
        return now(self::APPOINTMENT_TIMEZONE)->toDateString();
    }

    /** True if the given Pacific date + time is earlier than the current minute in Oregon. */
    private function isPastInPacific(string $date, string $time): bool
    {
        $requested = date('Y-m-d', strtotime($date)) . ' ' . date('H:i', strtotime($time));

        return $requested < now(self::APPOINTMENT_TIMEZONE)->format('Y-m-d H:i');
    }

    public function show($id)
    {
        $appointment = Appointment::with(['lead.gjob.glazier'])->find($id);

        if (!$appointment) {
            return response()->json(['message' => 'Appointment not found.'], 404);
        }

        return response()->json($appointment);
    }

    public function glazier_appointments(Request $request)
    {
        try {
            $user = auth()->user();
            
            // Base query with exact relationships (glaziers pivot relation bhi load kar li hai)
            $query = Appointment::with(['lead.gjob.glaziers', 'lead.gjob.glazier']);

            // Agar user glazier hai (Role Level > 2), toh sirf uske assigned appointments dikhayein
            if ($user && $user->role && $user->role->level > 2) {
                $query->whereHas('lead.gjob', function($q) use ($user) {
                    $q->WhereHas('glaziers', function($subQ) use ($user) {
                          $subQ->where('users.id', $user->id);
                      });
                });
            }

            $appointments = $query->orderBy('date', 'asc')
                ->orderBy('time', 'asc')
                ->get();

            // Figma Timeline ke liye Date wise group karein
            $grouped = $appointments->groupBy('date');

            return response()->json([
                'success' => true,
                'data' => $grouped
            ], 200);

        } catch (\Exception $e) {
            return response()->json([
                'success' => false, 
                'error' => $e->getMessage(),
                'file' => $e->getFile(),
                'line' => $e->getLine()
            ], 500);
        }
    }
    
    public function index($leadId)
    {
        $appointments = Appointment::with(['lead.gjob.glazier', 'lead.gjob.glaziers'])
            ->where('lead_id', $leadId)
            ->orderBy('date', 'asc')
            ->orderBy('time', 'asc')
            ->get();

        return response()->json($appointments);
    }

    public function all_site_visit_get(Request $request)
    {
        try {
            $query = Appointment::with(['lead.gjob.glazier', 'lead.gjob.glaziers', 'lead.payments']);
            
            // Default: Oregon (Pacific) ki aaj ki date se start hoga
            $query->whereDate('date', '>=', $this->pacificToday());

            // Status Filter
            if ($request->filled('status')) {
                $query->where('status', $request->status);
            }

            // Glazier Filter
            if ($request->filled('glazier_id')) {
                $query->whereHas('lead.gjob', function($q) use ($request) {
                    $q->where('glazier_id', $request->glazier_id);
                });
            }

            // Search Filter
            if ($request->filled('search')) {
                $searchTerm = $request->search;
                $query->where(function($q) use ($searchTerm) {
                    $q->where('title', 'LIKE', "%{$searchTerm}%")
                      ->orWhereHas('lead', function($sq) use ($searchTerm) {
                          $sq->where('client_name', 'LIKE', "%{$searchTerm}%")
                            ->orWhere('lead_number', 'LIKE', "%{$searchTerm}%");
                      });
                });
            }

            // Auth Filter
            $user = auth()->user();
            if ($user && $user->role && $user->role->level > 2) {
                $query->whereHas('lead', function($q) use ($user) {
                    $q->where('created_by', $user->id);
                });
            }

            $appointments = $query->orderBy('date', 'asc')
                ->orderBy('time', 'asc')
                ->get();

            return response()->json($appointments);

        } catch (\Exception $e) {
            return response()->json(['error' => $e->getMessage()], 500);
        }
    }
    
    public function site_visit_get($leadId)
    {
            $appointments = Appointment::with(['lead.gjob.glazier', 'lead.gjob.glaziers'])
            ->where('lead_id', $leadId)
            ->orderBy('date', 'asc')
            ->orderBy('time', 'asc')
            ->get();

        return response()->json($appointments);
    }

    // Site Visit Store
    public function site_visit_store(Request $request, $leadId)
    {
        $validated = $request->validate([
            'title'       => 'required|string|max:255',
            'date'        => 'required|date|after_or_equal:' . $this->pacificToday(),
            'time'        => 'required',
            'end_time'    => 'nullable',
            'status'      => 'required|string',
            'description' => 'nullable|string',
            'icon'        => 'nullable|string',
            'glazier_id'  => 'nullable|exists:users,id',
        ]);

        if ($this->isPastInPacific($validated['date'], $validated['time'])) {
            return response()->json([
                'message' => 'Invalid Time: You cannot schedule a site visit in the past (Pacific Time).'
            ], 422);
        }

        // Agar request mein glazier_id nahi aayi, toh lead ke gjob ka glazier use karein
        $lead = Lead::with(['gjob.glazier', 'gjob.activities'])->findOrFail($leadId);
        $glazierId = $validated['glazier_id'] ?? ($lead->gjob->glazier_id ?? null);

        if ($glazierId) {
            $requestedTime = $validated['time'];
            $startTimeLimit = date('H:i:s', strtotime($requestedTime . ' -2 hours + 1 minute'));
            $endTimeLimit = date('H:i:s', strtotime($requestedTime . ' +2 hours - 1 minute'));

            $conflict = Appointment::where('date', $validated['date'])
                ->where('glazier_id', $glazierId) // 👈 Direct appointment table ka glazier check karein
                ->whereBetween('time', [$startTimeLimit, $endTimeLimit])
                ->exists();

            if ($conflict) {
                $readableTime = date('h:i A', strtotime($requestedTime));
                return response()->json([
                    'message' => "Schedule Conflict: Glazier needs a 2-hour gap. $readableTime is too close to another booking."
                ], 422);
            }
        }

        // 3. Create Appointment Record (glazier_id save ho jaye gi)
        $validated['lead_id'] = $leadId;
        $validated['type'] = 'site_visit';
        $validated['glazier_id'] = $glazierId; 

        // Transaction: visit, token aur history teeno save hon ya koi bhi nahi.
        // Beech mein error aaye to record DB mein nahi rahega (rollback).
        [$appointment, $encryptedId] = DB::transaction(function () use ($validated, $lead) {
            $appointment = Appointment::create($validated);
            $token = $appointment->publicToken();

            if ($lead->gjob) {
                $readableDate = date('M d, Y', strtotime($appointment->date));
                $readableTime = date('h:i A', strtotime($appointment->time));

                $lead->gjob->activities()->create([
                    'user_id'     => Auth::id(),
                    'action'      => 'Site Visit Scheduled',
                    'description' => "Site visit '{$appointment->title}' scheduled for {$readableDate} at {$readableTime}. Confirmation request sent to client.",
                ]);
            }

            return [$appointment, $token];
        });

        $frontendUrl = 'https://theglasspeople.com';
        $approvalLink = "{$frontendUrl}/site-visit/confirm/". $encryptedId;

        // Email aur SMS sirf kamyab save ke baad
        $this->sendScheduleEmail($appointment, 'Site Visit', $approvalLink);

        $clientPhone = $lead->phone ?? $lead->client_phone ?? null;
        if ($clientPhone) {
            $this->sendScheduleSms($clientPhone, $appointment, $approvalLink);
        }

        return response()->json([
            'message'       => 'Site visit logged successfully, SMS and Email sent to client.',
            'data'          => $appointment->load('lead.gjob'),
            'approval_link' => $approvalLink
        ], 201);
    }

    // Store new appointment
    public function store(Request $request, $leadId)
    {
        $validated = $request->validate([
            'title' => 'required|string|max:255',
            'type'  => 'required|in:site_visit,appointment',
            'date'  => 'required|date|after_or_equal:' . $this->pacificToday(),
            'time'  => 'required',
        ]);

        if ($this->isPastInPacific($validated['date'], $validated['time'])) {
            return response()->json([
                'message' => 'Invalid Time: You cannot schedule an appointment in the past (Pacific Time).'
            ], 422);
        }

        $lead = Lead::with('gjob')->findOrFail($leadId);
        $glazierId = $lead->gjob->glazier_id ?? null; 

        if ($glazierId) {
            $requestedTime = $validated['time'];
            $startTimeLimit = date('H:i:s', strtotime($requestedTime . ' -2 hours + 1 minute'));
            $endTimeLimit = date('H:i:s', strtotime($requestedTime . ' +2 hours - 1 minute'));

            $conflict = Appointment::where('date', $validated['date'])
                ->whereHas('lead.gjob', function($query) use ($glazierId) {
                    $query->where('glazier_id', $glazierId);
                })
                ->whereBetween('time', [$startTimeLimit, $endTimeLimit])
                ->exists();

            if ($conflict) {
                $readableTime = date('h:i A', strtotime($requestedTime));
                return response()->json([
                    'message' => "Schedule Conflict: Glazier needs a 2-hour gap. $readableTime is too close to another booking."
                ], 422);
            }
        }

        $appointment = Appointment::create([
            'lead_id' => $leadId,
            'title'   => $validated['title'],
            'type'    => $validated['type'],
            'date'    => $validated['date'],
            'time'    => $validated['time'],
        ]);

        $typeLabel = ucfirst(str_replace('_', ' ', $validated['type']));
        $this->sendScheduleEmail($appointment, $typeLabel);

        return response()->json($appointment->load('lead.gjob.glazier'), 201);
    }

    public function site_visit_update(Request $request, $id)
    {
        $validator = Validator::make($request->all(), [
            'title'       => 'required|string|max:255',
            'date'        => 'required|date',
            'time'        => 'required',
            'end_time'    => 'nullable',
            'status'      => 'required|string',
            'description' => 'nullable|string',
            'type'        => 'required|string',
            'icon'        => 'nullable|string',
            'glazier_id'  => 'nullable|exists:users,id',
        ]);

        if ($validator->fails()) {
            return response()->json(['errors' => $validator->errors()], 422);
        }

        try {
            $appointment = Appointment::with('lead.gjob.activities')->find($id);

            if (!$appointment) {
                return response()->json(['message' => 'Appointment not found.'], 404);
            }

            // Agar request mein glazier_id bheji hi nahi gayi to purana glazier rakhein (null na karein)
            $requestedGlazierId = $request->has('glazier_id') ? $request->glazier_id : $appointment->glazier_id;

            // Date/time ko ek hi format mein compare karein.
            // DB "09:00:00" deta hai aur form "09:00" bhejta hai — seedha compare karne se
            // har save par "changed" samjha jata tha aur client ko bila wajah reschedule SMS/email chali jati thi.
            $oldDateNorm = $appointment->date ? date('Y-m-d', strtotime($appointment->date)) : null;
            $oldTimeNorm = $appointment->time ? date('H:i', strtotime($appointment->time)) : null;
            $newDateNorm = date('Y-m-d', strtotime($request->date));
            $newTimeNorm = date('H:i', strtotime($request->time));

            $isDateTimeChanged = ($oldDateNorm !== $newDateNorm) || ($oldTimeNorm !== $newTimeNorm);
            $isGlazierChanged  = ((string) $appointment->glazier_id !== (string) $requestedGlazierId);

            // Conflict Check agar time ya glazier change hua ho
            if ($requestedGlazierId && ($isDateTimeChanged || $isGlazierChanged)) {
                $requestedTime = $request->time;
                $startTimeLimit = date('H:i:s', strtotime($requestedTime . ' -2 hours + 1 minute'));
                $endTimeLimit = date('H:i:s', strtotime($requestedTime . ' +2 hours - 1 minute'));

                $conflict = Appointment::where('date', $request->date)
                    ->where('glazier_id', $requestedGlazierId)
                    ->where('id', '!=', $id) // Current appointment ko chor kar baaki check karein
                    ->whereBetween('time', [$startTimeLimit, $endTimeLimit])
                    ->exists();

                if ($conflict) {
                    $readableTime = date('h:i A', strtotime($requestedTime));
                    return response()->json([
                        'message' => "Schedule Conflict: Glazier needs a 2-hour gap. $readableTime is too close to another booking."
                    ], 422);
                }
            }

            $oldStatus = $appointment->status;

            // Transaction: update, token aur history teeno save hon ya koi bhi nahi.
            $encryptedId = DB::transaction(function () use ($request, $appointment, $requestedGlazierId, $isDateTimeChanged, $isGlazierChanged, $oldStatus) {
                $appointment->update([
                    'title'       => $request->title,
                    'date'        => $request->date,
                    'time'        => $request->time,
                    'end_time'    => $request->end_time,
                    'status'      => $request->status,
                    'description' => $request->description,
                    'type'        => $request->type,
                    'icon'        => $request->icon ?? 'bi-chat-dots',
                    'glazier_id'  => $requestedGlazierId,
                ]);

                // Fresh data reload (naye glazier ke saath).
                // Pehle yahan `$appointment->load();` tha — load() ko relation ka naam chahiye,
                // khaali call par "Too few arguments" error aata tha aur save fail ho jata tha.
                $appointment->refresh();
                $appointment->load('lead.gjob.activities');

                $isStatusChanged = ($oldStatus !== $request->status);

                $lead = $appointment->lead;
                $token = $appointment->publicToken();

                // History / Activity Log
                if ($lead && $lead->gjob) {
                    $changes = [];
                    if ($isDateTimeChanged) {
                        $newDate = date('M d, Y', strtotime($request->date));
                        $newTime = date('h:i A', strtotime($request->time));
                        $changes[] = "rescheduled to {$newDate} at {$newTime}";
                    }
                    if ($isGlazierChanged) {
                        $changes[] = "glazier reassigned";
                    }
                    if ($isStatusChanged) {
                        $changes[] = "status changed to '{$request->status}'";
                    }
                    if (empty($changes)) {
                        $changes[] = "details updated";
                    }

                    $lead->gjob->activities()->create([
                        'user_id'     => Auth::id(),
                        'action'      => 'Site Visit Updated',
                        'description' => "Site visit '{$appointment->title}' was " . implode(' and ', $changes) . ".",
                    ]);
                }

                return $token;
            });

            $lead = $appointment->lead;
            $frontendUrl = 'https://theglasspeople.com';
            $approvalLink = "{$frontendUrl}/site-visit/confirm/". $encryptedId;

            // Send notification if Date, Time or Glazier changed
            if (($isDateTimeChanged || $isGlazierChanged) && !in_array(strtolower($request->status), ['completed', 'cancelled'])) {
                $typeLabel = ucfirst(str_replace('_', ' ', $request->type)) . ' Rescheduled';
                
                // Email (Is mein ab updated glazier ka naam jaye ga)
                $this->sendScheduleEmail($appointment, $typeLabel, $approvalLink);
                
                // SMS
                $clientPhone = $lead ? ($lead->phone ?? $lead->client_phone ?? null) : null;
                if ($clientPhone) {
                    $this->sendScheduleSms($clientPhone, $appointment, $approvalLink, 'rescheduled');
                }
            }

            return response()->json([
                'message' => 'Site visit updated successfully!',
                'data'    => $appointment->load('lead.gjob')
            ], 200);

        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Error updating site visit.',
                'error'   => $e->getMessage()
            ], 500);
        }
    }

    public function destroy($id)
    {
        try {
            $appointment = Appointment::with('lead.gjob.activities')->find($id);

            if (!$appointment) {
                return response()->json(['message' => 'Appointment not found.'], 404);
            }

            $lead = $appointment->lead;
            $title = $appointment->title;
            $dateFormatted = date('M d, Y', strtotime($appointment->date));
            $timeFormatted = date('h:i A', strtotime($appointment->time));

            // Transaction: history aur delete dono hon ya koi bhi nahi
            DB::transaction(function () use ($appointment, $lead, $title, $dateFormatted, $timeFormatted) {
                // Activity Log
                if ($lead && $lead->gjob) {
                    $lead->gjob->activities()->create([
                        'user_id'     => Auth::id(),
                        'action'      => 'Site Visit Cancelled',
                        'description' => "Site visit '{$title}' scheduled for {$dateFormatted} at {$timeFormatted} was deleted/cancelled.",
                    ]);
                }

                $appointment->delete();
            });

            // SMS sirf kamyab delete ke baad
            $clientPhone = $lead ? ($lead->phone ?? $lead->client_phone ?? null) : null;
            if ($clientPhone) {
                $messageText = "The Glass People: Hello {$lead->client_name}, your site visit '{$title}' on {$dateFormatted} at {$timeFormatted} has been cancelled. Contact us to reschedule. Reply STOP to opt out.";
                $this->sendRawSms($clientPhone, $messageText);
            }

            return response()->json(['message' => 'Appointment deleted successfully.'], 200);

        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Failed to delete appointment.',
                'error'   => $e->getMessage()
            ], 500);
        }
    }

    // Customer (bina login) ke liye: token se appointment dekhna
    public function showByToken($token)
    {
        $appointment = Appointment::where('public_token', $token)->firstOrFail();
        return $this->show($appointment->id);
    }

    // Customer (bina login) ke liye: token se status badalna
    public function updateStatusByToken(Request $request, $token)
    {
        $appointment = Appointment::where('public_token', $token)->firstOrFail();
        return $this->updateStatus($request, $appointment->id);
    }

    public function updateStatus(Request $request, $id)
    {
        $request->validate([
            'status' => 'required|in:pending,scheduled,completed,cancelled',
        ]);

        try {
            // Eager load relationships
            $appointment = Appointment::with(['lead.gjob.activities'])->findOrFail($id);
            
            $oldStatus = $appointment->status;
            $newStatus = $request->status;

            // Status update
            $appointment->status = $newStatus;
            $appointment->save();

            $lead = $appointment->lead;
            $formattedDate = date('M d, Y', strtotime($appointment->date));
            $formattedTime = date('h:i A', strtotime($appointment->time));

            // Action performer determination (Auth user or Customer/System)
            $userId = Auth::check() ? Auth::id() : 1; 

            // 1. Activity Log
            if ($lead && $lead->gjob) {
                $lead->gjob->activities()->create([
                    'user_id'     => $userId, // Logged-in user ki ID ya 0 for Customer/System
                    'action'      => 'Appointment Status Updated',
                    'description' => "Status for appointment '{$appointment->title}' (scheduled on {$formattedDate} at {$formattedTime}) was changed from '{$oldStatus}' to '{$newStatus}'.",
                ]);
            }

            // 2. In-App User Notification (Database Notification)
            // Check if assigned user exists (e.g., glazier or lead assigned user)
            $adminUser = User::whereHas('role', function($q) {
                    $q->where('level', 3);
                })->inRandomOrder()->first();

            $assignedTo = $adminUser ? $adminUser->id : 1;
            if ($assignedTo) {
                \App\Models\UserNotification::create([
                    'title'        => 'Appointment Status Updated',
                    'msg'          => "Appointment '{$appointment->title}' status changed from {$oldStatus} to {$newStatus}.",
                    'type'         => 'appointment_status',
                    'lead_id'      => $appointment->lead_id,
                    'user_id'      => $assignedTo,
                    'from_user_id' => 0, // Who triggered it
                    'read_at'      => null,
                ]);
            }

            return response()->json([
                'success' => true,
                'message' => 'Status updated, history logged, and notification created successfully.',
                'data'    => $appointment
            ], 200);

        } catch (\Exception $e) {
            Log::error('Status update failed', [
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString(),
            ]);
            return response()->json([
                'success' => false,
                'message' => 'Failed to update status',
                'error'   => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Private Helper function to trigger Mail and log in `emails` table.
     * $approvalLink optional hai (store() isay bagair call karta tha, jis se error aata tha).
     */
    private function sendScheduleEmail(Appointment $appointment, string $typeLabel, ?string $approvalLink = null)
    {
        try {
            $appointment->loadMissing(['lead.gjob']); // 👈 appointment ka glazier load karein
            $lead = $appointment->lead;

            if (!$lead) {
                Log::warning('Schedule Email Failed: No associated Lead.', ['appointment_id' => $appointment->id]);
                return;
            }

            $customerEmail = $lead->email ?? $lead->customer_email ?? null;
            if (empty($customerEmail)) {
                Log::warning('Schedule Email Skipped: Customer email missing.', ['lead_id' => $lead->id]);
                return;
            }

            $gjob = $lead->gjob;
            $refCode = $gjob->job_number 
                ?? $lead->order_no 
                ?? $lead->lead_number 
                ?? "LD-{$lead->id}";

            $mailData = [
                'customer_name'  => $lead->client_name ?? 'Valued Customer',
                'reference_code' => $refCode,
                'type'           => $typeLabel,
                'schedule_date'  => $appointment->date . ' ' . $appointment->time,
                'site_address'   => $lead->address ?? $lead->job_address ?? null,
                'glazier_name'   => $appointment->glazier->name ?? ($gjob->glazier->name ?? null), // 👈 Selected glazier name pass ho ga
                'notes'          => $appointment->description,
                'approval_link'  => $approvalLink,
            ];

            $sender = env('SENDER_EMAIL', 'sales@theglasspeople.com');
            $subject = "Action Required: Confirm Your {$typeLabel} - Ref: {$refCode}";

            $mailable = new ScheduleConfirmationMail($mailData);
            Mail::to($customerEmail)->send($mailable);

            $htmlContent = $mailable->render();

            Email::create([
                'sender'    => $sender,
                'receiver'  => $customerEmail,
                'subject'   => $subject,
                'html_body' => $htmlContent,
                'type'      => 'sent',
                'is_read'   => true,
            ]);

            Log::info('Schedule Confirmation Email Sent & Saved to DB', [
                'appointment_id' => $appointment->id,
                'customer_email' => $customerEmail,
            ]);

        } catch (\Throwable $e) {
            Log::error('Schedule Email Sending Error: ' . $e->getMessage());
        }
    }

    /**
     * Schedule / reschedule SMS.
     * Bhejna, number normalize karna, sent/failed log karna aur delivery receipt (delivered/failed)
     * sab SmsSender service sambhalti hai — is liye status ab asli aata hai, hamesha "sent" nahi.
     *
     * $kind: 'scheduled' | 'rescheduled'
     */
    private function sendScheduleSms(string $phone, Appointment $appointment, string $approvalLink, string $kind = 'scheduled')
    {
        try {
            $lead = $appointment->lead;
            $clientName = $lead->client_name ?? 'Customer';
            $formattedDate = date('d M Y', strtotime($appointment->date));
            $formattedTime = date('h:i A', strtotime($appointment->time));

            $messageText = "The Glass People: Hello {$clientName}, your site visit has been {$kind} for {$formattedDate} at {$formattedTime}. Confirm or leave a note: {$approvalLink} Reply STOP to opt out.";

            SmsSender::send($phone, $messageText);
        } catch (\Throwable $e) {
            Log::error('Schedule SMS Error: ' . $e->getMessage());
        }
    }

    /**
     * Raw custom SMS (e.g. cancellation) — wahi SmsSender service.
     */
    private function sendRawSms(string $phone, string $messageText)
    {
        try {
            SmsSender::send($phone, $messageText);
        } catch (\Throwable $e) {
            Log::error('Raw SMS Error: ' . $e->getMessage());
        }
    }
}