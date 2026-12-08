<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\GJob;
use App\Models\Lead;
use App\Models\PurchaseOrder;
use App\Models\Supplier;
use App\Models\User;
use Illuminate\Http\Request;

class GlobalSearchController extends Controller
{
    public function search(Request $request)
    {
        $q = trim((string) $request->query('q', ''));
        if (mb_strlen($q) < 2) {
            return response()->json([]);
        }

        $like = "%{$q}%";

        // 1. Leads & Quotes (Exclude leads that have already become Jobs / Won)
        $leads = Lead::query()
            ->where(function ($sub) use ($like) {
                $sub->where('client_name', 'like', $like)
                    ->orWhere('care_of', 'like', $like)
                    ->orWhere('lead_number', 'like', $like)
                    ->orWhere('order_no', 'like', $like)
                    ->orWhere('email', 'like', $like)
                    ->orWhere('phone', 'like', $like)
                    ->orWhere('company', 'like', $like)
                    ->orWhere('address', 'like', $like)
                    ->orWhere('job_address', 'like', $like);
            })
            ->where(function ($qBuilder) {
                // Apne Lead status values ke mutabiq rakhein (e.g. 'won', 'converted', 'job')
                $qBuilder->whereNull('status')
                    ->orWhereNotIn('status', ['won', 'converted', 'job', 'work_order']);
            })
            ->whereDoesntHave('gjob', function ($jobQ) {
                // Agar GJob sirf initial 'lead' stage mein hai to lead rehne do,
                // lekin agar job aage barh chuki hai (status != 'lead' ya work_status set hai) to job mein dikhao
                $jobQ->where(function ($sub) {
                    $sub->where('status', '!=', 'lead')
                        ->orWhereNotNull('work_status');
                });
            })
            ->latest('id')
            ->limit(4)
            ->get()
            ->map(fn (Lead $l) => [
                'id' => $l->id,
                'title' => $l->client_name ?: ($l->company ?: "Lead #{$l->id}"),
                'subtitle' => collect([
                    $l->lead_number,
                    $l->phone,
                    $l->company,
                    $l->email,
                ])->filter()->implode(' • '),
                'status' => $l->status,
                'route' => "/admin/leads/{$l->id}",
            ]);

        // 2. Work Orders (GJob -> gjobs table)
        $workOrders = GJob::query()
            ->with('lead:id,client_name,lead_number,job_address,address')
            ->where(function ($sub) use ($like) {
                $sub->where('job_number', 'like', $like)
                    ->orWhere('title', 'like', $like)
                    ->orWhere('description', 'like', $like)
                    ->orWhere('status', 'like', $like)
                    ->orWhere('work_status', 'like', $like)
                    ->orWhereHas('lead', function ($lq) use ($like) {
                        $lq->where('client_name', 'like', $like)
                            ->orWhere('lead_number', 'like', $like)
                            ->orWhere('job_address', 'like', $like)
                            ->orWhere('address', 'like', $like);
                    });
            })
            ->latest('id')
            ->limit(4)
            ->get()
            ->map(fn (GJob $w) => [
                'id' => $w->id,
                'title' => $w->job_number ?: ($w->title ?: "Job #{$w->id}"),
                'subtitle' => collect([
                    $w->lead?->client_name,
                    $w->title,
                    $w->lead?->job_address ?: $w->lead?->address,
                ])->filter()->implode(' • '),
                'status' => $w->work_status ?: $w->status,
                'route' => "/admin/work-orders/{$w->id}",
            ]);

        // 3. Suppliers
        $suppliers = Supplier::query()
            ->where(function ($sub) use ($like) {
                $sub->where('name', 'like', $like)
                    ->orWhere('phone', 'like', $like)
                    ->orWhere('email', 'like', $like)
                    ->orWhere('address', 'like', $like);
            })
            ->latest('id')
            ->limit(4)
            ->get()
            ->map(fn (Supplier $s) => [
                'id' => $s->id,
                'title' => $s->name ?: "Supplier #{$s->id}",
                'subtitle' => collect([
                    $s->phone,
                    $s->email,
                    $s->address,
                ])->filter()->implode(' • '),
                'status' => null,
                'route' => '/admin/suppliers',
            ]);

        // 4. Glaziers (Users with role 'glazier')
        $glaziers = User::query()
            ->whereHas('role', fn ($rq) => $rq->where('name', 'glazier'))
            ->where(function ($sub) use ($like) {
                $sub->where('name', 'like', $like)
                    ->orWhere('email', 'like', $like)
                    ->orWhere('phone', 'like', $like);
            })
            ->latest('id')
            ->limit(3)
            ->get()
            ->map(fn (User $g) => [
                'id' => $g->id,
                'title' => $g->name ?: "Glazier #{$g->id}",
                'subtitle' => collect([
                    $g->phone,
                    $g->email,
                ])->filter()->implode(' • '),
                'status' => null,
                'route' => '/admin/glaziers',
            ]);

        // 5. Purchase Orders
        $purchaseOrders = PurchaseOrder::query()
            ->with(['supplier:id,name', 'lead:id,client_name,lead_number'])
            ->where(function ($sub) use ($like) {
                $sub->where('po_number', 'like', $like)
                    ->orWhere('notes', 'like', $like)
                    ->orWhere('status', 'like', $like)
                    ->orWhere('payment_status', 'like', $like)
                    ->orWhereHas('supplier', fn ($sq) => $sq->where('name', 'like', $like))
                    ->orWhereHas('lead', function ($lq) use ($like) {
                        $lq->where('client_name', 'like', $like)
                            ->orWhere('lead_number', 'like', $like);
                    });
            })
            ->latest('id')
            ->limit(3)
            ->get()
            ->map(fn (PurchaseOrder $po) => [
                'id' => $po->id,
                'title' => $po->po_number ?: "PO #{$po->id}",
                'subtitle' => collect([
                    $po->supplier?->name,
                    $po->lead?->client_name,
                    $po->lead?->lead_number,
                ])->filter()->implode(' • '),
                'status' => $po->status ?: $po->payment_status,
                'route' => '/admin/purchase-order',
            ]);

        return response()->json([
            'leads' => $leads,
            'work_orders' => $workOrders,
            'suppliers' => $suppliers,
            'glaziers' => $glaziers,
            'purchase_orders' => $purchaseOrders,
        ]);
    }
}
