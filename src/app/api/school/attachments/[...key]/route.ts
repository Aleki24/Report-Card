import { getCaller } from '@/lib/auth-server';
import { getCurrentStudent } from '@/lib/student/get-current-student';
import { createSupabaseAdmin } from '@/lib/supabase-admin';
import { isRoleIn, STAFF_TEACHING_ROLES } from '@/lib/roles';
import { homeworkKey, reference } from '@/lib/storage/homework';
import { objects } from '@/lib/storage/r2';

export async function GET(request: Request) {
    const caller = await getCaller();
    const denied = new Response(null, { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
    if (!caller?.schoolId) return denied;
    const { schoolId, role, userId } = caller;
    const key = homeworkKey(new URL(request.url).pathname, schoolId);
    if (!key || (role !== 'STUDENT' && !isRoleIn(role, STAFF_TEACHING_ROLES))) return denied;
    const url = reference(key);
    const db = createSupabaseAdmin();
    let work = db.from('assignments').select('id').eq('school_id', schoolId).eq('file_url', url);
    let handin = db.from('assignment_submissions').select('id, assignments!inner(school_id,created_by)')
        .eq('assignments.school_id', schoolId).eq('file_url', url);
    if (role === 'STUDENT') {
        const student = await getCurrentStudent();
        if (!student || student.schoolId !== schoolId) return denied;
        work = student.gradeStreamId ? work.or('grade_stream_id.eq.' + student.gradeStreamId + ',grade_stream_id.is.null') : work.is('grade_stream_id', null);
        handin = handin.eq('student_id', userId);
    } else if (role !== 'ADMIN') handin = handin.eq('assignments.created_by', userId);
    if (!(await work.limit(1)).data?.length && !(await handin.limit(1)).data?.length) return denied;
    return new Response(null, { status: 307, headers: {
        Location: await objects('assignment-files').signGet(key), 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer',
    } });
}
