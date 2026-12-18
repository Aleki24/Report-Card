import { NextRequest, NextResponse } from 'next/server';
import { auth, createClerkClient } from '@clerk/nextjs/server';
import { createSupabaseAdmin } from '@/lib/supabase-admin';
import { ASSIGNABLE_ROLES, isRoleIn } from '@/lib/roles';
import { getCurrentAcademicYearId } from '@/lib/auth-server';
import { assertInSchool, errorResponse } from '@/lib/platform/access';
import { revokeInviteCodes } from '@/lib/invite-codes';
import { accessAction } from '@/lib/account-access';
import { normalizeMpesaPhone } from '@/lib/phone';
import { isUuid } from '@/lib/postgrest';
import { classTeacherReplaceQuestion, classTeacherReplaceResponse, setClassTeacher } from '@/lib/class-teacher-server';

/** One subject a teacher takes, as the Users forms send it. */
interface SubjectEntry {
    subject_id?: string;
    grade_id?: string;
    grade_stream_id?: string | null;
}

export async function PUT(request: NextRequest) {
    try {
        const { userId } = await auth();
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const supabase = createSupabaseAdmin();

        // Verify admin
        const { data: adminProfile } = await supabase
            .from('users')
            .select('role, school_id, is_active')
            .eq('id', userId)
            .maybeSingle();

        if (!adminProfile || adminProfile.is_active === false) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        if (adminProfile.role !== 'ADMIN' || !adminProfile.school_id) {
            return NextResponse.json({ error: 'Only admins can update users.' }, { status: 403 });
        }

        const body = await request.json();
        const {
            user_id,
            first_name,
            last_name,
            phone,
            role,
            is_active,
            job_title,
            // New assignment fields
            class_teacher_grade_stream_id,   // string | null | undefined
            subject_teacher_subjects,         // { subject_id, grade_id }[] | undefined
            is_also_subject_teacher,          // boolean (for class teachers who also teach subjects)
            replace_class_teacher,            // boolean: go ahead when the class change replaces someone
        } = body;

        if (!user_id) {
            return NextResponse.json({ error: 'user_id is required' }, { status: 400 });
        }

        // Verify the target user belongs to the same school
        const { data: targetUser } = await supabase
            .from('users')
            .select('id, school_id, role, is_active, first_name, last_name')
            .eq('id', user_id)
            .maybeSingle();

        if (!targetUser || targetUser.school_id !== adminProfile.school_id) {
            return NextResponse.json({ error: 'User not found in your school' }, { status: 404 });
        }

        // Access changes are independent of a profile edit. A stale edit must
        // never restore a departed staff member or rewrite their assignments.
        if (body.access_action !== undefined) {
            if (user_id === userId) return NextResponse.json({ error: 'Ask another admin to change your access.' }, { status: 400 });
            const expected = accessAction(targetUser).action;
            if (body.access_action !== expected) return NextResponse.json({ error: 'Access changed. Refresh Users before continuing.' }, { status: 409 });
            const restoring = expected === 'restore';
            if (restoring) await revokeInviteCodes(supabase, user_id);
            const { data: changed, error } = await supabase.from('users')
                .update({ is_active: restoring }).eq('id', user_id).eq('school_id', adminProfile.school_id)
                .eq('is_active', targetUser.is_active).select('id').maybeSingle();
            if (error) throw error;
            if (!changed) return NextResponse.json({ error: 'Account changed. Refresh Users.' }, { status: 409 });
            if (!restoring) await stopSessions(supabase, user_id);
            return NextResponse.json({ success: true });
        }
        if (is_active !== undefined && typeof is_active !== 'boolean') {
            return NextResponse.json({ error: 'Invalid access status.' }, { status: 400 });
        }
        if (is_active === true && !targetUser.is_active) {
            return NextResponse.json({ error: 'Use Restore access for an existing login or send a fresh invite to a new user.' }, { status: 409 });
        }

        if (role !== undefined && !isRoleIn(role, ASSIGNABLE_ROLES)) {
            return NextResponse.json({ error: 'Invalid role.' }, { status: 400 });
        }
        // An admin demoting or deactivating their own account can leave the
        // school with nobody able to manage it.
        if (user_id === userId && ((role !== undefined && role !== 'ADMIN') || is_active === false)) {
            return NextResponse.json({ error: 'You cannot remove your own admin access. Ask another admin to do it.' }, { status: 400 });
        }

        // A student needs a students row (class and level), which only Add
        // Student creates. Switching an account to STUDENT without one left it
        // signed in to a student app where every screen failed.
        if (role === 'STUDENT' && targetUser.role !== 'STUDENT') {
            const { data: studentRow } = await supabase
                .from('students')
                .select('id')
                .eq('id', user_id)
                .maybeSingle();
            if (!studentRow) {
                return NextResponse.json(
                    { error: 'This account has no student record. Use Add Student to enrol a learner in a class.' },
                    { status: 400 }
                );
            }
        }

        const currentYearId = await getCurrentAcademicYearId(supabase, adminProfile.school_id);
        const effectiveRole = role || targetUser.role;
        const classChange = class_teacher_grade_stream_id && currentYearId
            ? { schoolId: adminProfile.school_id as string, yearId: currentYearId, streamId: class_teacher_grade_stream_id as string, userId: user_id as string }
            : null;

        // Everything that can refuse the class is checked before anything is
        // saved: the role used to be written first, so a refused class left a
        // teacher marked CLASS_TEACHER with no class.
        if (class_teacher_grade_stream_id) {
            if (typeof class_teacher_grade_stream_id !== 'string' || !isUuid(class_teacher_grade_stream_id)) {
                return NextResponse.json({ error: 'Choose a class from the list.' }, { status: 400 });
            }
            if (!currentYearId) {
                return NextResponse.json({ error: 'Set up the academic year before assigning a class teacher.' }, { status: 400 });
            }
            if (effectiveRole !== 'CLASS_TEACHER' && effectiveRole !== 'SUBJECT_TEACHER') {
                return NextResponse.json({ error: 'Only teachers can be class teachers.' }, { status: 400 });
            }
        }
        if (Array.isArray(subject_teacher_subjects)) {
            await assertInSchool('grade_streams', (subject_teacher_subjects as SubjectEntry[]).map(s => s.grade_stream_id), adminProfile.school_id);
        }
        if (classChange && replace_class_teacher !== true) {
            const question = await classTeacherReplaceQuestion(supabase, classChange);
            if (question) return classTeacherReplaceResponse(question);
        }

        // Build update payload (only include fields that were provided)
        const updates: Record<string, string | boolean | null> = {};
        if (first_name !== undefined) updates.first_name = first_name.trim();
        if (last_name !== undefined) updates.last_name = last_name.trim();
        if (phone !== undefined) {
            if (typeof phone !== 'string') return NextResponse.json({ error: 'Enter a phone number or leave it blank.' }, { status: 400 });
            updates.phone = normalizeMpesaPhone(phone) ?? phone.trim();
        }
        if (role !== undefined) updates.role = role;
        if (is_active === false && targetUser.is_active) updates.is_active = false;
        // job_title only applies to non-teaching STAFF; clear it for any other role
        // so a role change (e.g. STAFF → Teacher) doesn't leave a stale title behind.
        if (role !== undefined) updates.job_title = role === 'STAFF' ? (job_title || null) : null;
        else if (job_title !== undefined) updates.job_title = job_title || null;

        // Update user profile if there are changes
        if (Object.keys(updates).length > 0) {
            const { error } = await supabase
                .from('users')
                .update(updates)
                .eq('id', user_id).eq('school_id', adminProfile.school_id);

            if (error) {
                return NextResponse.json({ error: 'Could not save this profile. Check the details and try again.' }, { status: 400 });
            }
        }
        if (updates.is_active === false) await stopSessions(supabase, user_id);
        else if (role && role !== targetUser.role) await revokeInviteCodes(supabase, user_id);

        // A role that does not teach leaves this year's class and subjects.
        // Earlier years stay: they name the teacher on those report cards.
        if (role && ['ADMIN', 'STUDENT', 'STAFF'].includes(role) && currentYearId) {
            await supabase
                .from('class_teachers')
                .delete()
                .eq('user_id', user_id)
                .eq('academic_year_id', currentYearId);

            const { data: stRecord } = await supabase
                .from('subject_teachers')
                .select('id')
                .eq('user_id', user_id)
                .maybeSingle();

            if (stRecord) {
                await supabase
                    .from('subject_teacher_assignments')
                    .delete()
                    .eq('subject_teacher_id', stRecord.id)
                    .eq('academic_year_id', currentYearId);
            }
        }

        // ── Handle Class Teacher assignment ──
        if (class_teacher_grade_stream_id !== undefined) {
            if (classChange) {
                // One transaction: the class's old class teacher is released and
                // becomes a subject teacher, and this teacher leaves any other class.
                await setClassTeacher(supabase, classChange);
            } else if ((class_teacher_grade_stream_id === null || class_teacher_grade_stream_id === '') && currentYearId) {
                // Remove this year's class only; past years stay on their report cards.
                await supabase
                    .from('class_teachers')
                    .delete()
                    .eq('user_id', user_id)
                    .eq('academic_year_id', currentYearId);
            }
        }

        // ── Handle Subject Teacher assignments ──
        // Only this year's rows are reconciled, by subject and grade: a pair
        // the form still lists keeps its row as it is (a stream-specific
        // assignment made on the class's Subject Teachers screen stays
        // stream-specific), a dropped pair is removed, a new pair is added.
        // The forms send subject and grade only, and rewriting every row
        // turned "Grade 7 East" into all of Grade 7 and wiped past years.
        if (subject_teacher_subjects !== undefined && currentYearId) {
            const validSubjects = ((subject_teacher_subjects || []) as SubjectEntry[]).filter(
                (s): s is SubjectEntry & { subject_id: string; grade_id: string } => !!s.subject_id && !!s.grade_id
            );
            const pairKey = (s: { subject_id: string; grade_id: string }) => `${s.subject_id}|${s.grade_id}`;
            const wanted = new Map(validSubjects.map(s => [pairKey(s), s]));

            // Get or create subject_teachers record
            let { data: stRecord } = await supabase
                .from('subject_teachers')
                .select('id')
                .eq('user_id', user_id)
                .maybeSingle();

            if (validSubjects.length > 0) {
                // Create subject_teachers record if it doesn't exist
                if (!stRecord) {
                    const { data: newSt, error: newStError } = await supabase
                        .from('subject_teachers')
                        .insert({ user_id })
                        .select('id')
                        .single();
                    if (newStError || !newSt) throw newStError ?? new Error('Could not save teacher.');
                    stRecord = newSt;
                }

                if (stRecord) {
                    const { data: current, error: currentError } = await supabase
                        .from('subject_teacher_assignments')
                        .select('id, subject_id, grade_id')
                        .eq('subject_teacher_id', stRecord.id)
                        .eq('academic_year_id', currentYearId);
                    if (currentError) throw currentError;
                    const held = new Set((current ?? []).map(pairKey));

                    const dropped = (current ?? []).filter(a => !wanted.has(pairKey(a))).map(a => a.id);
                    if (dropped.length > 0) {
                        const { error: deleteError } = await supabase.from('subject_teacher_assignments').delete().in('id', dropped);
                        if (deleteError) throw deleteError;
                    }

                    const added = [...wanted.values()].filter(s => !held.has(pairKey(s))).map(sub => ({
                        subject_teacher_id: stRecord!.id,
                        subject_id: sub.subject_id,
                        grade_id: sub.grade_id,
                        grade_stream_id: sub.grade_stream_id || null,
                        academic_year_id: currentYearId,
                    }));
                    if (added.length > 0) {
                        const { error: insertError } = await supabase.from('subject_teacher_assignments').insert(added);
                        if (insertError) {
                            console.error('Failed to insert subject assignments:', insertError);
                            return NextResponse.json({ error: 'Could not save the subjects. Check them and try again.' }, { status: 400 });
                        }
                    }
                }
            } else if (stRecord && !is_also_subject_teacher) {
                // No subjects left this year. Earlier years' rows stay, so
                // the subject_teachers record they hang on stays too.
                await supabase
                    .from('subject_teacher_assignments')
                    .delete()
                    .eq('subject_teacher_id', stRecord.id)
                    .eq('academic_year_id', currentYearId);
            }
        }

        return NextResponse.json({ success: true });
    } catch (err: unknown) {
        return errorResponse('update-user', err);
    }
}

async function stopSessions(db: ReturnType<typeof createSupabaseAdmin>, id: string) {
    await revokeInviteCodes(db, id);
    if (!id.startsWith('user_')) return;
    // Access is already blocked in the database, including if Clerk is unavailable.
    try {
        const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
        const { data } = await clerk.sessions.getSessionList({ userId: id, status: 'active', limit: 100 });
        await Promise.all(data.map(session => clerk.sessions.revokeSession(session.id)));
    } catch {
        console.warn('Access stopped. Clerk session cleanup could not be confirmed.');
    }
}
