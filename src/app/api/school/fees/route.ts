import { NextRequest, NextResponse } from 'next/server';
import { internalError } from '@/lib/api-errors';
import { getAccess } from '@/lib/platform/access';
import { createSupabaseAdmin } from '@/lib/supabase-admin';
import { computeFeeStatus, feeAmount, afterPayment } from '@/lib/fees';
import { embedOne, fetchAllRows } from '@/lib/postgrest';

export async function GET(request: NextRequest) {
    try {
        const caller = await getAccess();
        if (!caller) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { searchParams } = new URL(request.url);
        const termId = searchParams.get('term_id');

        const supabase = createSupabaseAdmin();
        const { userId, schoolId, role } = caller;
        if (!schoolId) return NextResponse.json({ data: [] });
        // Students read their own fees; the admin and finance staff everyone's.
        // Teachers and other staff have no fee view.
        if (role !== 'STUDENT' && !caller.can('fees.view')) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }

        // Paged: a school past 1,000 fee records in a term had its list, and
        // the Expected/Collected totals summed from it, silently cut short.
        const { rows: data, error } = await fetchAllRows(() => {
            let query = supabase
                .from('student_fees')
                .select(`
                    id, total_fee, paid_amount, due_date, status, notes, created_at, updated_at,
                    terms ( id, name ),
                    students!inner ( id, admission_number, current_grade_stream_id, users ( first_name, last_name ), grade_streams ( full_name ) )
                `)
                .eq('school_id', schoolId);

            // Students see only their own fees
            if (role === 'STUDENT') {
                query = query.eq('student_id', userId);
            }

            if (termId) {
                query = query.eq('term_id', termId);
            }

            return query.order('created_at', { ascending: false }).order('id');
        });

        if (error) throw error;

        const mapped = data.map(f => {
            const term = embedOne(f.terms);
            const student = embedOne(f.students);
            const name = embedOne(student?.users);
            return {
                id: f.id,
                totalFee: Number(f.total_fee),
                paidAmount: Number(f.paid_amount),
                balance: afterPayment(Number(f.total_fee), Number(f.paid_amount)),
                dueDate: f.due_date,
                status: f.status,
                notes: f.notes,
                termId: term?.id ?? null,
                termName: term?.name,
                studentName: name ? `${name.first_name} ${name.last_name}` : null,
                admissionNumber: student?.admission_number,
                // Match records to students by id, never by admission number:
                // admission numbers are optional, so many students have none.
                studentId: student?.id ?? null,
                gradeStreamId: student?.current_grade_stream_id ?? null,
                className: embedOne(student?.grade_streams)?.full_name ?? null,
                createdAt: f.created_at,
                updatedAt: f.updated_at,
            };
        });

        return NextResponse.json({ data: mapped });
    } catch (err: unknown) {
        return internalError('fees', err);
    }
}

export async function POST(request: NextRequest) {
    try {
        const caller = await getAccess();
        if (!caller) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        if (!caller.can('fees.manage')) {
            return NextResponse.json({ error: 'Only the bursar or admin can bill students.' }, { status: 403 });
        }

        const supabase = createSupabaseAdmin();
        const schoolId = caller.schoolId;
        if (!schoolId) return NextResponse.json({ error: 'No school' }, { status: 400 });

        const body = await request.json();
        const { student_id, term_id, total_fee, due_date, notes } = body;

        if (!student_id || !term_id || total_fee == null) {
            return NextResponse.json({ error: 'student_id, term_id, and total_fee are required' }, { status: 400 });
        }

        const total = feeAmount(total_fee);

        if (total === null) {
            return NextResponse.json({ error: 'Enter a non-negative fee with up to two decimal places.' }, { status: 400 });
        }

        // Verify the student and term actually belong to this school — prevents
        // billing records being created against another school's records.
        const [{ data: studentRow }, { data: termRow }] = await Promise.all([
            supabase.from('students').select('id, users!inner(school_id)').eq('id', student_id).eq('users.school_id', schoolId).maybeSingle(),
            supabase.from('terms').select('id').eq('id', term_id).eq('school_id', schoolId).maybeSingle(),
        ]);
        if (!studentRow) {
            return NextResponse.json({ error: 'Student not found in your school' }, { status: 404 });
        }
        if (!termRow) {
            return NextResponse.json({ error: 'Term not found in your school' }, { status: 404 });
        }

        // paid_amount/status are derived from the fee_payments ledger (see
        // POST /api/school/fees/[id]/payments), so this only ever touches
        // total_fee/due_date/notes — never overwrite an existing row's
        // ledger-derived paid_amount by blindly upserting it.
        const { data: existing, error: lookupError } = await supabase
            .from('student_fees')
            .select('id, paid_amount')
            .eq('student_id', student_id)
            .eq('term_id', term_id)
            .maybeSingle();

        if (lookupError) throw lookupError;
        const duplicate = () => NextResponse.json({ error: 'Already billed for this term. Open the existing bill to edit it or record a payment.' }, { status: 409 });
        if (existing && body.create_only) return duplicate();

        let data;
        if (existing) {
            const { data: updated, error } = await supabase
                .from('student_fees')
                .update({
                    total_fee: total,
                    due_date: due_date || null,
                    notes: notes || null,
                    status: computeFeeStatus(total, Number(existing.paid_amount)),
                    updated_at: new Date().toISOString(),
                })
                .eq('id', existing.id)
                .select()
                .single();
            if (error) throw error;
            data = updated;
        } else {
            const { data: inserted, error } = await supabase
                .from('student_fees')
                .insert({
                    school_id: schoolId,
                    student_id,
                    term_id,
                    total_fee: total,
                    paid_amount: 0,
                    due_date: due_date || null,
                    notes: notes || null,
                    status: computeFeeStatus(total, 0),
                })
                .select()
                .single();
            if (error?.code === '23505') return duplicate();
            if (error) throw error;
            data = inserted;
        }

        return NextResponse.json({ data });
    } catch (err: unknown) {
        return internalError('fees', err);
    }
}
