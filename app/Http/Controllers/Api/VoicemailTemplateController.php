<?php
// app/Http/Controllers/Api/VoicemailTemplateController.php
namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\VoicemailTemplate;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Voicemail message templates shared by all staff.
 * They are managed from the Dialer page and loaded by the call widget during a call.
 */
class VoicemailTemplateController extends Controller
{
    private function rules(): array
    {
        return [
            'title' => 'required|string|max:60',
            'body'  => 'required|string|max:500',
        ];
    }

    // GET /communications/voicemail-templates
    public function index(): JsonResponse
    {
        $templates = VoicemailTemplate::orderBy('sort_order')->orderBy('id')->get(['id', 'title', 'body']);

        return response()->json(['data' => $templates]);
    }

    // POST /communications/voicemail-templates
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate($this->rules());
        $data['sort_order'] = (int) VoicemailTemplate::max('sort_order') + 1;

        $template = VoicemailTemplate::create($data);

        return response()->json(['data' => $template->only(['id', 'title', 'body'])], 201);
    }

    // PUT /communications/voicemail-templates/{id}
    public function update(Request $request, int $id): JsonResponse
    {
        $template = VoicemailTemplate::findOrFail($id);
        $template->update($request->validate($this->rules()));

        return response()->json(['data' => $template->only(['id', 'title', 'body'])]);
    }

    // DELETE /communications/voicemail-templates/{id}
    public function destroy(int $id): JsonResponse
    {
        VoicemailTemplate::findOrFail($id)->delete();

        return response()->json(['success' => true]);
    }
}