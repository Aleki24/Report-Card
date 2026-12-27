import { getCaller, canViewStudentRecords } from '@/lib/auth-server';
import { createSupabaseAdmin } from '@/lib/supabase-admin';
import { photoRoute, privatePhoto, photoReference } from '@/lib/storage/photos';
import { readBytes } from '@/lib/storage/r2';

export async function GET(request: Request) {
    const caller = await getCaller();
    const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
    const missing = new Response(null, { status: 404, headers });
    if (!caller?.schoolId) return missing;
    const key = new URL(request.url).pathname.slice(photoRoute.length);
    const url = photoReference(key);
    if (!privatePhoto(url, caller.schoolId)) return missing;
    const db = createSupabaseAdmin();
    const { data: learner } = await db.from('students').select('id, users!inner(school_id)')
        .eq('users.school_id', caller.schoolId).eq('avatar_url', url).maybeSingle();
    if (learner) {
        if (!await canViewStudentRecords(caller, learner.id)) return missing;
    } else {
        const { data: staff } = await db.from('users').select('id').eq('school_id', caller.schoolId)
            .neq('role', 'STUDENT').eq('avatar_url', url).maybeSingle();
        if (!staff || (caller.role !== 'ADMIN' && staff.id !== caller.userId)) return missing;
    }
    return new Response(await readBytes('photos', key, 2097152), {
        headers: { ...headers, 'Content-Type': 'image/' + key.split('.').pop() },
    });
}
