import { createSupabaseAdmin } from '@/lib/supabase-admin';
import { errorResponse } from '@/lib/platform/access';
import { requirePlatformOwner } from '@/lib/platform-owner';
import { downloadStudyFile, uploadStudyFile } from '@/lib/study-resources-server';

export async function GET(request: Request) {
    try {
        await requirePlatformOwner();
        return await downloadStudyFile(createSupabaseAdmin(), null, request);
    } catch (e) {
        return errorResponse('study file', e);
    }
}

export async function POST(request: Request) {
    try {
        await requirePlatformOwner();
        return await uploadStudyFile(createSupabaseAdmin(), request);
    } catch (e) {
        return errorResponse('study upload', e);
    }
}
