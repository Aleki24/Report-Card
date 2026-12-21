import { createSupabaseAdmin } from '@/lib/supabase-admin';
import { errorResponse } from '@/lib/platform/access';
import { downloadStudyFile, reader } from '@/lib/study-resources-server';

export async function GET(request: Request) {
    try {
        const db = createSupabaseAdmin();
        return await downloadStudyFile(db, await reader(db), request);
    } catch (e) {
        return errorResponse('study file', e);
    }
}
