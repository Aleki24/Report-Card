import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { createSupabaseAdmin } from '@/lib/supabase-admin';
import { getActiveUserProfile, getCurrentAcademicYearId } from '@/lib/auth-server';
import { fetchAllRows } from '@/lib/postgrest';
import { internalError } from '@/lib/api-errors';
import { getTeacherPermissions, isStreamVisibleToTeacher, isExamVisibleToTeacher } from '@/lib/teacher-utils';
import { STAFF_TEACHING_ROLES, isRoleIn } from '@/lib/roles';

export async function GET(request: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    
    const supabase = createSupabaseAdmin();
    const userProfile = await getActiveUserProfile(userId);

    if (!userProfile) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const schoolId = userProfile.school_id;
    if (!schoolId) return NextResponse.json({ data: [] });

    // Every learner's marks in a class is staff material. There was no role
    // check here at all, so any signed-in student could read their whole
    // class's results, released or not.
    const role = userProfile.role;
    if (!isRoleIn(role, STAFF_TEACHING_ROLES)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const streamId = searchParams.get('stream_id');
    const examId = searchParams.get('exam_id');

    if (!streamId) return NextResponse.json({ error: 'Stream ID required' }, { status: 400 });

    // Scope to a single term/year. "Total points" and overall grade are a
    // per-term KCSE concept (points across a term's subjects); without this the
    // caller summed a student's marks across every term and year, so totals blew
    // past the points-band table and the overall grade showed '—' (or an
    // inflated grade early in a term). Derive the term from the current exam.
    let termId: string | null = null;
    let yearId: string | null = null;
    if (examId) {
        const { data: examRow } = await supabase
            .from('exams')
            .select('term_id, academic_year_id, school_id')
            .eq('id', examId)
            .maybeSingle();
        if (!examRow || examRow.school_id !== schoolId) return NextResponse.json({ error: 'Exam not found' }, { status: 404 });
        if (examRow) {
            termId = examRow.term_id;
            yearId = examRow.academic_year_id;
        }
    }

    // Without an exam, the class's marks for this academic year (the terms
    // the broadsheet offers), not every year it has been in school.
    if (!examId) yearId = await getCurrentAcademicYearId(supabase, schoolId);

    const perms = role === 'ADMIN' ? null : await getTeacherPermissions(userId, yearId ?? undefined);
    if (perms) {
      const { data: stream } = await supabase.from('grade_streams').select('id, grade_id')
        .eq('school_id', schoolId).eq('id', streamId).maybeSingle();
      if (!stream || !isStreamVisibleToTeacher(stream, perms)) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    }

    // A class has thousands of marks a year (45 learners x 11 subjects x
    // several exams a term), past PostgREST's 1,000-row page: read them all.
    const { rows: marks, error } = await fetchAllRows(() => {
        let query = supabase
            .from('exam_marks')
            .select(`
                id, raw_score, percentage, grade_symbol, student_id, exam_id, remarks,
                exams!inner ( id, school_id, grade_id, grade_stream_id, name, exam_type, subject_id, term_id, academic_year_id, subjects(name, code) ),
                students!inner ( current_grade_stream_id, admission_number, users!inner(first_name, last_name, school_id) )
            `)
            .eq('exams.school_id', schoolId)
            .eq('students.current_grade_stream_id', streamId)
            .eq('students.users.school_id', schoolId);
        if (termId) query = query.eq('exams.term_id', termId);
        if (yearId) query = query.eq('exams.academic_year_id', yearId);
        return query.order('id');
    });

    if (error) return internalError('exam-marks/stream', error);

    return NextResponse.json({ data: perms ? marks.filter(row => {
      const paper = Array.isArray(row.exams) ? row.exams[0] : row.exams;
      return paper && (!paper.grade_stream_id || paper.grade_stream_id === streamId) &&
        isExamVisibleToTeacher({ ...paper, grade_stream_id: streamId }, perms);
    }) : marks });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
