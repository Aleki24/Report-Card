import { isLockedOutStudentStatus } from '@/lib/student/status-access';
import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { createSupabaseAdmin } from '@/lib/supabase-admin';
import { createInviteCode, notifyInviteCode, revokeInviteCodes } from '@/lib/invite-codes';

export async function POST(request: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { user_id } = await request.json();
    if (!user_id) {
      return NextResponse.json({ error: 'User ID required' }, { status: 400 });
    }

    const supabase = createSupabaseAdmin();

    // Verify the requester is an admin and get their school_id
    const { data: adminUser } = await supabase
      .from('users')
      .select('role, school_id, is_active')
      .eq('id', userId)
      .single();

    if (!adminUser || adminUser.is_active === false) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (adminUser.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Only admins can reset passwords' }, { status: 403 });
    }

    // Get the target user's role and verify same school
    const { data: targetUser, error: userError } = await supabase
      .from('users')
      .select('id, role, first_name, phone, school_id, is_active')
      .eq('id', user_id)
      .maybeSingle();

    if (userError || !targetUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    if (!adminUser.school_id || targetUser.school_id !== adminUser.school_id) {
      return NextResponse.json({ error: 'User not found in your school' }, { status: 404 });
    }

    if (!targetUser.is_active && targetUser.id.startsWith('user_')) {
      return NextResponse.json({ error: 'Access has been stopped. Restore access in Users before resetting this password.' }, { status: 409 });
    }

    // Best-effort delivery — the code is still shown to the admin below
    // regardless of whether this succeeds. Students are contacted via their
    // guardian's phone/email; everyone else via their own phone.
    let notifyPhone = targetUser.phone;
    let notifyEmail: string | null = null;
    if (targetUser.role === 'STUDENT') {
      const { data: student, error: studentError } = await supabase
        .from('students')
        .select('guardian_phone, guardian_email, status')
        .eq('id', targetUser.id)
        .maybeSingle();
      if (studentError) throw studentError;
      if (!student || isLockedOutStudentStatus(student.status)) {
        return NextResponse.json({ error: 'Check this learner’s enrolment in People before issuing a code.' }, { status: 409 });
      }
      notifyPhone = student?.guardian_phone || null;
      notifyEmail = student?.guardian_email || null;
    }

    const { data: school } = await supabase.from('schools').select('name').eq('id', targetUser.school_id).maybeSingle();

    await revokeInviteCodes(supabase, targetUser.id);
    const inviteCode = await createInviteCode(supabase, targetUser.id, targetUser.school_id, targetUser.role);
    const notified = await notifyInviteCode({
      phone: notifyPhone,
      email: notifyEmail,
      firstName: targetUser.first_name,
      schoolName: school?.name || 'your school',
      code: inviteCode,
    });

    return NextResponse.json({
      success: true,
      password: inviteCode, // Keeping the key as "password" for now so the UI doesn't break entirely, but it's actually the code
      message: `Generated new invite code: ${inviteCode}`,
      notified,
    });

  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
