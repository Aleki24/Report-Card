import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { createSupabaseAdmin } from '@/lib/supabase-admin';
import { SCHOOL_SUBJECT_VIEW } from '@/lib/school-subjects';
import { filterSubjectsForGrade, isSubjectOfferedAtGrade } from '@/lib/curriculum-bands';

/**
 * Who teaches each subject in a class.
 *
 * The name printed against a subject on report cards and the class marksheet
 * comes from `subject_teacher_assignments`. Until now those rows could only be
 * created while inviting a teacher, so a subject whose teacher was never
 * assigned — or who has since changed — printed no name, with nowhere for an
 * admin to correct it. This exposes the mapping directly: read the subjects
 * for a class with their current teacher, and set or clear one.
 *
 * Assignments are per subject + grade (+ stream when the class is streamed),
 * matching how fetchSubjectTeachers resolves names for the reports.
 */

async function requireAdmin() {
    const { userId } = await auth();
    if (!userId) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };

    const supabase = createSupabaseAdmin();
    const { data: profile } = await supabase
        .from('users')
        .select('role, school_id, is_active')
        .eq('id', userId)
        .maybeSingle();

    if (!profile || profile.is_active === false) {
        return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
    }
    if (profile.role !== 'ADMIN' || !profile.school_id) {
        return { error: NextResponse.json({ error: 'Only admins can manage subject teachers.' }, { status: 403 }) };
    }
    return { supabase, schoolId: profile.school_id as string };
}

/** The school's current academic year, which assignments are scoped to. */
async function currentYearId(supabase: ReturnType<typeof createSupabaseAdmin>, schoolId: string) {
    const { data, error } = await supabase
        .from('academic_years')
        .select('id, name')
        .eq('school_id', schoolId)
        .order('start_date', { ascending: false })
        .limit(1)
        .maybeSingle();
    if (error) throw new Error('Could not load the academic year.');
    return data;
}

export async function GET(request: NextRequest) {
    try {
        const ctx = await requireAdmin();
        if ('error' in ctx) return ctx.error;
        const { supabase, schoolId } = ctx;

        const { searchParams } = new URL(request.url);
        const gradeId = searchParams.get('grade_id');
        const gradeStreamId = searchParams.get('grade_stream_id');
        if (!gradeId) return NextResponse.json({ error: 'grade_id is required' }, { status: 400 });

        const year = await currentYearId(supabase, schoolId);
        const yearId = year?.id;

        // Subjects offered at this grade's academic level, then narrowed to the
        // band the class sits in — CBC shares one academic level from
        // Pre-Primary to Grade 12, so the level alone would list every CBC
        // learning area against a Grade 11 class.
        const { data: grade } = await supabase
            .from('grades')
            .select('academic_level_id, code, name_display')
            .eq('id', gradeId)
            .maybeSingle();

        // Scoped to this school. Without the school filter this returned every
        // school's subjects at that academic level — 76 CBC subjects where the
        // school owns 42 — so an admin picked a subject teacher from a list
        // containing other schools' learning areas, and could assign one.
        const { data: levelSubjects } = await supabase
            .from(SCHOOL_SUBJECT_VIEW)
            .select('id, name, code, display_order')
            .eq('school_id', schoolId)
            .eq('academic_level_id', grade?.academic_level_id || '')
            .order('display_order');

        const subjects = filterSubjectsForGrade(levelSubjects || [], grade);

        // Everyone who could hold a subject.
        const { data: staff } = await supabase
            .from('users')
            .select('id, first_name, last_name, role, username, email')
            .eq('school_id', schoolId)
            .in('role', ['CLASS_TEACHER', 'SUBJECT_TEACHER', 'ADMIN'])
            .eq('is_active', true);

        // `grades` is a shared table — every school's Grade 7 is the same row —
        // so grade_id alone matches other schools' assignments. The academic
        // year is what scopes this to one school; without one there is nothing
        // to read yet, and reading unscoped would cross the tenant boundary.
        const assignments = yearId
            ? (await supabase
                .from('subject_teacher_assignments')
                .select('id, subject_id, grade_stream_id, subject_teacher_id')
                .eq('grade_id', gradeId)
                .eq('academic_year_id', yearId)).data || []
            : [];

        const teacherIds = [...new Set(assignments.map(a => a.subject_teacher_id).filter(Boolean))] as string[];
        const { data: teacherRows } = teacherIds.length
            ? await supabase.from('subject_teachers').select('id, user_id').in('id', teacherIds)
            : { data: [] as { id: string; user_id: string }[] };
        const userIdByTeacher = new Map((teacherRows || []).map(t => [t.id, t.user_id]));

        // Stream-specific assignment wins over a grade-wide one, mirroring how
        // the reports resolve the name they print.
        // `scope` says where the shown teacher comes from: a stream view can
        // show the grade-wide teacher, which only the whole-grade view removes.
        const bySubject = new Map<string, { userId: string; scope: 'stream' | 'grade' }>();
        for (const a of assignments) {
            if (!a.subject_id) continue;
            if (a.grade_stream_id && a.grade_stream_id !== gradeStreamId) continue;
            if (a.grade_stream_id || !bySubject.has(a.subject_id)) {
                const uid = userIdByTeacher.get(a.subject_teacher_id || '');
                if (uid) bySubject.set(a.subject_id, { userId: uid, scope: a.grade_stream_id ? 'stream' : 'grade' });
            }
        }

        const staffName = (u: { first_name: string | null; last_name: string | null }) =>
            [u.first_name, u.last_name].filter(Boolean).join(' ').trim();
        return NextResponse.json({
            year: year ?? null,
            subjects: (subjects || []).map(s => ({
                id: s.id,
                name: s.name,
                code: s.code,
                teacher_user_id: bySubject.get(s.id)?.userId ?? null,
                teacher_scope: bySubject.get(s.id)?.scope ?? null,
            })),
            staff: (staff || []).map(u => {
                const name = staffName(u);
                const duplicate = staff?.some(t => t.id !== u.id && staffName(t).toLowerCase() === name.toLowerCase());
                const identifier = u.username || u.email || u.id;
                return { id: u.id, name: !name ? identifier : duplicate ? name + ' · ' + identifier : name };
            }).sort((a, b) => a.name.localeCompare(b.name)),
        });
    } catch (err: unknown) {
        return NextResponse.json({ error: err instanceof Error ? err.message : 'Unknown error' }, { status: 500 });
    }
}

export async function PATCH(request: NextRequest) {
    try {
        const ctx = await requireAdmin();
        if ('error' in ctx) return ctx.error;
        const { supabase, schoolId } = ctx;

        const { subject_id, grade_id, grade_stream_id, teacher_user_id, academic_year_id } = await request.json();
        if (!subject_id || !grade_id) {
            return NextResponse.json({ error: 'subject_id and grade_id are required' }, { status: 400 });
        }

        const year = await currentYearId(supabase, schoolId);
        const yearId = year?.id;
        if (!yearId) {
            return NextResponse.json({ error: 'Set up an academic year in Settings first.' }, { status: 400 });
        }

        // The subject must be one this school offers.
        const { data: subject } = await supabase
            .from(SCHOOL_SUBJECT_VIEW)
            .select('id, name, code, school_id, academic_level_id')
            .eq('id', subject_id)
            .eq('school_id', schoolId)
            .maybeSingle();
        if (!subject) {
            return NextResponse.json({ error: 'That subject is not offered by your school.' }, { status: 404 });
        }

        // …and must be taught at this class. The GET already narrows the picker
        // this way; without the same cut here the narrowing is only a
        // suggestion, and a CBC learning area could still be assigned to a
        // Form 4 class through a direct request.
        const { data: patchGrade } = await supabase
            .from('grades')
            .select('id, code, name_display, academic_level_id')
            .eq('id', grade_id)
            .maybeSingle();
        if (!patchGrade) {
            return NextResponse.json({ error: 'Invalid grade.' }, { status: 400 });
        }
        if (
            subject.academic_level_id &&
            patchGrade.academic_level_id &&
            subject.academic_level_id !== patchGrade.academic_level_id
        ) {
            return NextResponse.json(
                { error: `${subject.name?.trim() || 'That subject'} is not taught under ${patchGrade.name_display}'s curriculum.` },
                { status: 400 },
            );
        }
        if (!isSubjectOfferedAtGrade(subject, patchGrade)) {
            return NextResponse.json(
                { error: `${subject.name?.trim() || 'That subject'} is not taught at ${patchGrade.name_display}.` },
                { status: 400 },
            );
        }

        if (academic_year_id && academic_year_id !== yearId) {
            return NextResponse.json({ error: 'The academic year changed. Refresh before assigning a teacher.' }, { status: 409 });
        }
        if (grade_stream_id) {
            const { data: stream } = await supabase.from('grade_streams').select('id')
                .eq('id', grade_stream_id).eq('grade_id', grade_id).eq('school_id', schoolId).maybeSingle();
            if (!stream) return NextResponse.json({ error: 'Choose a stream in this class.' }, { status: 400 });
        }

        let match = supabase.from('subject_teacher_assignments').select('id')
            .eq('subject_id', subject_id).eq('grade_id', grade_id).eq('academic_year_id', yearId);
        match = grade_stream_id ? match.eq('grade_stream_id', grade_stream_id) : match.is('grade_stream_id', null);
        const { data: existing, error: matchError } = await match;
        if (matchError) throw new Error('Could not check the existing assignment.');
        if (teacher_user_id === null) {
            if (existing?.length) {
                const { error } = await supabase.from('subject_teacher_assignments').delete()
                    .eq('academic_year_id', yearId).in('id', existing.map(row => row.id));
                if (error) throw new Error('Could not remove the assignment.');
            }
            return NextResponse.json({ success: true, cleared: true });
        }

        // Validate the new teacher before touching the previous assignment.
        const { data: target } = await supabase.from('users').select('id')
            .eq('id', teacher_user_id).eq('school_id', schoolId).eq('is_active', true)
            .in('role', ['CLASS_TEACHER', 'SUBJECT_TEACHER', 'ADMIN']).maybeSingle();
        if (!target) return NextResponse.json({ error: 'Choose an active teacher in your school.' }, { status: 404 });

        // A teacher only gets a subject_teachers row when they first hold a
        // subject, so create it on demand rather than requiring the invite flow.
        let { data: teacher } = await supabase
            .from('subject_teachers')
            .select('id')
            .eq('user_id', teacher_user_id)
            .maybeSingle();
        if (!teacher) {
            const { data: created, error } = await supabase
                .from('subject_teachers')
                .insert({ user_id: teacher_user_id })
                .select('id')
                .single();
            if (error || !created) {
                return NextResponse.json({ error: 'Could not create the teacher record.' }, { status: 500 });
            }
            teacher = created;
        }

        if (existing?.length === 1) {
            const { data: saved, error } = await supabase.from('subject_teacher_assignments')
                .update({ subject_teacher_id: teacher.id }).eq('id', existing[0].id).eq('academic_year_id', yearId).select('id').single();
            if (error || !saved) return NextResponse.json({ error: 'Could not change the assignment. Refresh and try again.' }, { status: 409 });
            return NextResponse.json({ success: true });
        }
        if (existing && existing.length > 1) {
            return NextResponse.json({ error: 'Multiple teachers are assigned here. Clear the assignment first, then choose one teacher.' }, { status: 409 });
        }

        const { error: insertError } = await supabase.from('subject_teacher_assignments').insert({
            subject_teacher_id: teacher.id,
            subject_id,
            grade_id,
            grade_stream_id: grade_stream_id || null,
            academic_year_id: yearId,
        });
        if (insertError) {
            return NextResponse.json({ error: insertError.message }, { status: 400 });
        }

        return NextResponse.json({ success: true });
    } catch (err: unknown) {
        return NextResponse.json({ error: err instanceof Error ? err.message : 'Unknown error' }, { status: 500 });
    }
}
