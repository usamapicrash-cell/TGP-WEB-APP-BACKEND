<?php

use Illuminate\Support\Facades\Route;
use App\Http\Controllers\Api\{
    DashboardController,
    AuthController,
    ReportController,
    LogoutController,
    UserController,
    LeadController,
    LeadTypeController,
    JobController,
    JobMediaController,
    JobPaymentController,
    JobChatController,
    JobSiteVisitController,
    SupplierController,
    ItemController,
    PurchaseOrderController,
    QuoteController,
    LeadActivityController,
    InvoiceController,
    HelcimController,
    AppointmentController,
    NotificationController,
    EmailController,
    SmsCommunicationController,
    CallLogController,
    GlobalSearchController,
};
use App\Http\Controllers\QuickBooksController;
use Illuminate\Http\Request;

// Customer confirm link (bina login, sirf random token se)
Route::get('/appointments/confirm/{token}', [AppointmentController::class, 'showByToken'])->middleware('throttle:30,1');
Route::put('/appointments/confirm/{token}/status', [AppointmentController::class, 'updateStatusByToken'])->middleware('throttle:10,1');

        
Route::get('/quickbooks/connect', [QuickBooksController::class, 'connect']);
Route::get('/quickbooks/callback', [QuickBooksController::class, 'callback']);

Route::post('/payment/webhook', [HelcimController::class, 'handleWebhook']);
Route::post('/website/lead', [LeadController::class, 'web_store'])->middleware('throttle:5,1');
Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:10,1');
Route::post('/password/email', [AuthController::class, 'sendResetLinkEmail'])->middleware('throttle:5,1');
Route::post('/password/reset', [AuthController::class, 'resetPassword'])->middleware('throttle:5,1');
Route::middleware('auth:sanctum')->group(function () {
    Route::get('/notifications', [NotificationController::class, 'index']);
    Route::patch('/notifications/{id}/read', [NotificationController::class, 'markAsRead']);
    Route::post('/notifications/mark-all-read', [NotificationController::class, 'markAllRead']);
    
    Route::post('/logout', [AuthController::class, 'logout']);
    // Portal ke andar (login ke saath) appointment dekhna / status badalna
    Route::get('/appointments/{id}', [AppointmentController::class, 'show']);
    Route::put('/appointments/{id}/status', [AppointmentController::class, 'updateStatus']);

    Route::get('/user', function(Request $request) {
        return $request->user();
    });

    Route::put('/user/profile-update', [UserController::class, 'updateProfile']);
    Route::put('/user/password-update', [UserController::class, 'updatePassword']);

    
    // 🔐 Super Admin
    Route::middleware('role:super_admin')->group(function () {
        Route::post('/executives', [UserController::class, 'createExecutive']);
    });

    // 🔐 Executive
    Route::middleware('role:executive')->group(function () {
        Route::post('/admins', [UserController::class, 'createAdmin']);
    });

    // 🔐 Admin + Executive
    Route::middleware('role:executive,admin')->group(function () {
        Route::get('/dashboard-data', [DashboardController::class, 'index']);
        Route::get('/reports/analytics', [ReportController::class, 'analytics']);   // 👈 naya route
        Route::get('/global-search', [GlobalSearchController::class, 'search']);

        // Get emails for a specific lead/customer
        Route::get('/emails', [EmailController::class, 'index']);
        Route::get('/emails_supplier', [EmailController::class, 'emails_supplier']);
        Route::patch('/emails/{email}/read', [EmailController::class, 'markAsRead']);
        // Send a new email manually with attachments
        Route::post('/emails/send', [EmailController::class, 'sendEmail']);
        
        Route::get('/users', [UserController::class, 'index']); // 👈 Add this line
        Route::delete('/users/{id}', [UserController::class, 'destroy']); // 👈 Add this line
        Route::get('/lead-types', [LeadTypeController::class, 'index']);
        Route::put('/users/{id}', [UserController::class, 'update']); // 👈 Yeh line add karein
        Route::post('/lead-types', [LeadTypeController::class, 'store']);
        Route::delete('/lead-types/{id}', [LeadTypeController::class, 'delete']);
        
        Route::get('/suppliers', [SupplierController::class, 'index']);
        Route::get('/suppliers/{supplier}', [SupplierController::class, 'show']); // ✅ single view
        Route::post('/suppliers', [SupplierController::class, 'store']);
        Route::put('/suppliers/{supplier}', [SupplierController::class, 'update']);
        Route::delete('/suppliers/{supplier}', [SupplierController::class, 'destroy']);

        // Items
        Route::get('/items', [ItemController::class, 'index']);
        Route::get('/items/{item}', [ItemController::class, 'show']); // ✅ single view
        Route::post('/items', [ItemController::class, 'store']);
        Route::put('/items/{item}', [ItemController::class, 'update']);
        Route::delete('/items/{item}', [ItemController::class, 'destroy']);

        Route::post('/glaziers', [UserController::class, 'createGlazier']);
        Route::post('/users/{id}/reset-password', [UserController::class, 'resetPass']);

        // QuickBooks (sirf login wale admin/executive)
        Route::get('/quickbooks/status', [QuickBooksController::class, 'getStatus']);
        Route::post('/quickbooks/disconnect', [QuickBooksController::class, 'disconnect']);
        Route::get('/quickbooks/inventory', [QuickBooksController::class, 'getInventory']);
        Route::post('/quickbooks/create-item', [QuickBooksController::class, 'createItem']);

        // Leads
        Route::apiResource('leads', LeadController::class);
        Route::get('/admin/dashboard-stats', [LeadController::class, 'getDashboardStats']);
        Route::patch('/leads/{lead}/assign', [JobController::class, 'assign']);

        
        // Convert Lead → Job
        Route::post('/leads/{lead}/convert-to-job', [JobController::class, 'store']);

        Route::post('/leads/{lead}/quote', [QuoteController::class, 'storeOrUpdate']);
        Route::get('/leads/{lead}/quotes', [QuoteController::class, 'index']);
        Route::get('/quotes/{quote}/pdf', [QuoteController::class, 'generatePdf']);
        Route::patch('/quotes/{quote}/status', [QuoteController::class, 'updateStatus']);

        
        Route::delete('/purchase-orders/delete-file', [PurchaseOrderController::class, 'deleteFile']);
        Route::get('/purchase-orders', [PurchaseOrderController::class, 'index']);
        Route::get('/purchase-orders/{purchaseOrder}', [PurchaseOrderController::class, 'show']);
        Route::delete('/purchase-orders/{purchaseOrder}', [PurchaseOrderController::class, 'delete']);
        
        Route::post('/purchase-orders', [PurchaseOrderController::class, 'store']);
        Route::post('/purchase-orders/{purchaseOrder}/payment', [PurchaseOrderController::class, 'addPayment']);

        Route::patch('/purchase-orders/{purchaseOrder}/status',[PurchaseOrderController::class, 'updateStatus']);
        Route::patch('/purchase-orders/{purchaseOrder}/update',[PurchaseOrderController::class, 'update']);
    });

    // 🔐 Glazier + Admin
    Route::middleware('role:admin,glazier')->group(function () {
        Route::get('lead/{leadid}', [LeadController::class, 'getlead_Glazier']);
        // Jobs
        Route::get('/jobs', [JobController::class, 'index']);
        Route::get('/jobs/{job}', [JobController::class, 'show']);
        Route::put('/jobs/{job}', [JobController::class, 'update']);

        Route::post('/glazier/attendance', [JobController::class, 'recordAttendance']);
        Route::post('/jobs/glazier', [JobController::class, 'glazierJob']);
        Route::post('/jobs/glazier/all', [JobController::class, 'glazierJobAll']);
        Route::put('/jobs/Markedcomplete/{job}', [JobController::class, 'Markedcomplete']);
        // Job Progress
        Route::post('/jobs/{job}/progress', [JobController::class, 'updateProgress']);
        Route::post('/jobs/{job}/schedule', [JobController::class, 'updateSchedule']);

        // Media
        Route::post('/jobs/{job}/media', [JobMediaController::class, 'store']);
        Route::get('/jobs/{job}/media', [JobMediaController::class, 'index']);
        Route::delete('/jobs/{job}/media/{media}', [JobMediaController::class, 'destroy']);
        Route::get('/jobs/{job}/media/{media}/download', [JobMediaController::class, 'download']);
        
        // Invoice & Payment routes
        Route::get('leads/{lead}/invoices', [InvoiceController::class, 'index']);
        Route::post('payments/manual', [InvoiceController::class, 'recordManualPayment']);
        
        // Get payment summary
        Route::get('/jobs/{job}/payments/summary', [JobPaymentController::class, 'summary']);


        Route::post('/leads/{lead}/helcim-link', [HelcimController::class, 'generateLink']);
        Route::post('/payments/manual', [HelcimController::class, 'recordManual']);
        Route::get('/invoice/{id}/pdf', [HelcimController::class, 'downloadPDF']);
        Route::post('/invoice/{id}/resend-link', [HelcimController::class, 'resendHelcimLink']);

        Route::get('/leads/{leadId}/appointments', [AppointmentController::class, 'index']);
        Route::post('/leads/{leadId}/appointments', [AppointmentController::class, 'store']);
        Route::delete('/appointments/{id}', [AppointmentController::class, 'destroy']);

        Route::get('/glazier/appointments', [AppointmentController::class, 'glazier_appointments']);
        Route::get('/appointments', [AppointmentController::class, 'all_site_visit_get']);
        Route::get('/appointments/lead/{leadId}', [AppointmentController::class, 'site_visit_get']);
        Route::post('/appointments/lead/{leadId}', [AppointmentController::class, 'site_visit_store']);
        Route::put('/appointments/{leadId}', [AppointmentController::class, 'site_visit_update']);

        // Chat
        // Send chat message
        Route::get('/chat/conversations', [JobChatController::class, 'getConversations']);
        Route::get('/chat/unread-count', [JobChatController::class, 'unreadCount']); // sidebar badge
        Route::post('/jobs/{job}/chat', [JobChatController::class, 'store']);

        // Get all chat messages for a job
        Route::get('/jobs/{job}/chat', [JobChatController::class, 'index']);

        Route::get('/purchase-orders-glazier', [PurchaseOrderController::class, 'po_glazier']);

        // Site Visits
        Route::post('/jobs/{job}/site-visits', [JobSiteVisitController::class, 'store']);

        Route::get('/leads/{leadId}/activities', [LeadActivityController::class, 'index']);
        Route::post('/leads/{leadId}/activities', [LeadActivityController::class, 'store']);


        Route::prefix('communications')->group(function () {
            Route::get('/voice-token', [SmsCommunicationController::class, 'getVoiceToken']);
            Route::get('/sms-history', [SmsCommunicationController::class, 'getHistory']);
            Route::post('/send-sms', [SmsCommunicationController::class, 'sendSms']);
            Route::post('/drop-voicemail', [SmsCommunicationController::class, 'dropOutboundVoicemail']);
            Route::post('/drop-voicemail/cancel', [SmsCommunicationController::class, 'cancelVoicemailDrop']);

            // Voicemail templates (managed from the Dialer page)
            Route::get('/voicemail-templates', [\App\Http\Controllers\Api\VoicemailTemplateController::class, 'index']);

            Route::get('/missed-calls', [CallLogController::class, 'missedCalls']);
            Route::post('/call-logs/mark-seen', [CallLogController::class, 'markAllSeen']);
            Route::get('/call-logs/{id}/voicemail', [SmsCommunicationController::class, 'streamVoicemail']);
            Route::get('/call-logs', [CallLogController::class, 'index']);        // 👈 naya
            Route::get('/lookup-caller', [CallLogController::class, 'lookupCaller']); // 👈 naya
            Route::post('/call-end', [CallLogController::class, 'markEnded']);
    });

        // 🔐 Call log delete: sirf admin
        Route::middleware('role:admin')->prefix('communications')->group(function () {
            Route::post('/call-logs/bulk-delete', [CallLogController::class, 'bulkDestroy']);

            // Voicemail templates: only admins can add / edit / delete (everyone can read them, see GET above)
            Route::post('/voicemail-templates', [\App\Http\Controllers\Api\VoicemailTemplateController::class, 'store']);
            Route::put('/voicemail-templates/{id}', [\App\Http\Controllers\Api\VoicemailTemplateController::class, 'update']);
            Route::delete('/voicemail-templates/{id}', [\App\Http\Controllers\Api\VoicemailTemplateController::class, 'destroy']);
        });



    });



    
});
        // Yeh route Vonage Webhook ke liye hai jahan customer ke reply ayenge
Route::middleware('vonage.webhook')->group(function () {
        Route::post('/communications/vonage/answer', [SmsCommunicationController::class, 'voiceAnswerWebhook']);
        Route::post('/communications/vonage/event', [SmsCommunicationController::class, 'voiceEventWebhook']);
        
        Route::match(['get', 'post'], '/vonage/webhook-sms', [SmsCommunicationController::class, 'handleInboundWebhook']);
        // Vonage SMS Delivery Receipt (delivered / failed)
        Route::match(['get', 'post'], '/vonage/sms-status', [SmsCommunicationController::class, 'handleDeliveryReceipt']);

        // Virtual test phone (VONAGE_TEST_NUMBER + TEST_PHONE_KEY set hone par hi kaam karta hai)
        Route::get('/test-phone/call-portal', [\App\Http\Controllers\Api\TestPhoneController::class, 'callPortal']);
        Route::get('/test-phone/sms', [\App\Http\Controllers\Api\TestPhoneController::class, 'sendSmsToPortal']);
        Route::post('/communications/vonage/after-connect', [SmsCommunicationController::class, 'voiceAfterConnect']);
        Route::post('/communications/vonage/recording', [SmsCommunicationController::class, 'voiceRecordingWebhook']);
});
