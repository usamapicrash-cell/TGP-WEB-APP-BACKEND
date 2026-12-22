<?php

namespace App\Http\Controllers;

use App\Models\GJob;

abstract class Controller
{
    /**
     * Super admin / executive (level 1-2): har job.
     * Admin / glazier: sirf wo job jo unki lead se bani ho, ya jis par wo assigned hon.
     * (Ye wohi rule hai jo JobController@show mein pehle se laga hai.)
     */
    protected function authorizeJobAccess(GJob $job): void
    {
        $user = auth()->user();

        if (!$user || !$user->role) {
            abort(403, 'Unauthorized');
        }

        if ($user->role->level <= 2) {
            return;
        }

        $isCreator  = $job->lead && (int) $job->lead->created_by === (int) $user->id;
        $isAssigned = (int) $job->glazier_id === (int) $user->id
            || $job->glaziers()->where('users.id', $user->id)->exists();

        if (!$isCreator && !$isAssigned) {
            abort(403, 'Unauthorized');
        }
    }
}
