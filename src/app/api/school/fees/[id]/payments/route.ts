import { NextRequest, NextResponse } from 'next/server';
import { MPESA_RECEIPT_UNIQUE_INDEX, internalError, isUniqueViolation, writeErrorMessage } from '@/lib/api-errors';
import { canViewStudentFees } from '@/lib/auth-server';
import { getAccess, type Access } from '@/lib/platform/access';
import { createSupabaseAdmin } from '@/lib/supabase-admin';
import { feeAmount, FEE_PAYMENT_METHODS, mapFeePaymentRow, normalizeReference, referenceProblem, type FeePaymentMethod } from '@/lib/fees';
import { methodLabel } from '@/lib/fee-account';

interface FeeRecordAccess {
    ok: true;
    caller: Access;
    fee: { id: string; school_id: string; student_id: string; total_fee: number; paid_amount: number; status: string };
}
interface FeeRecordAccessError {
    ok: false;
    response: NextResponse;
}

async function getFeeRecordForCaller(
    supabase: ReturnType<typeof createSupabaseAdmin>,
    feeId: string,
): Promise<FeeRecordAccess | FeeRecordAccessError> {
    const caller = await getAccess();
    if (!caller) return { ok: false, response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };

    const { data: fee } = await supabase
        .from('student_fees')
        .select('id, school_id, student_id, total_fee, paid_amount, status')
        .eq('id', feeId)
        .maybeSingle();

    if (!fee || fee.school_id !== caller.schoolId) {
        return { ok: false, response: NextResponse.json({ error: 'Not found' }, { status: 404 }) };
    }
    // Students see their own fees, finance staff everyone's; teachers none.
    if (!(await canViewStudentFees(caller, fee.student_id))) {
        return { ok: false, response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
    }

    return { ok: true, caller, fee };
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    try {
        const supabase = createSupabaseAdmin();
        const { id } = await params;
        const result = await getFeeRecordForCaller(supabase, id);
        if (!result.ok) return result.response;

        const { data, error } = await supabase
            .from('fee_payments')
            .select('*')
            .eq('student_fee_id', id)
            .order('paid_at', { ascending: false });

        if (error) throw error;

        return NextResponse.json({ data: (data ?? []).map(mapFeePaymentRow) });
    } catch (err: unknown) {
        return internalError('fee payments', err);
    }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    try {
        const supabase = createSupabaseAdmin();
        const { id } = await params;

        const result = await getFeeRecordForCaller(supabase, id);
        if (!result.ok) return result.response;
        if (!result.caller.can('fees.collect')) {
            return NextResponse.json({ error: 'Only the bursar, accountant or admin can record payments' }, { status: 403 });
        }
        const { fee } = result;

        const body = await request.json();
        const { amount, method, paid_at, notes, payer_name, phone_number, mpesa_receipt_number, reference } = body;

        const amountValue = feeAmount(amount);
        if (amountValue === null || amountValue <= 0) {
            return NextResponse.json({ error: 'Enter a positive amount with up to two decimal places.' }, { status: 400 });
        }
        if (method != null && !FEE_PAYMENT_METHODS.includes(method)) {
            return NextResponse.json({ error: 'Choose a payment method.' }, { status: 400 });
        }
        const methodValue: FeePaymentMethod = method ?? 'CASH';

        // Every non-cash payment carries what traces it: the M-Pesa code, the
        // bank slip or the cheque number. Older app builds send the M-Pesa code
        // as mpesa_receipt_number.
        const typed = typeof reference === 'string' ? reference : typeof mpesa_receipt_number === 'string' ? mpesa_receipt_number : null;
        const refProblem = referenceProblem(methodValue, typed);
        if (refProblem) return NextResponse.json({ error: refProblem }, { status: 400 });
        const code = methodValue === 'CASH' || methodValue === 'PESAPAL' ? null : normalizeReference(typed);
        // The M-Pesa code is unique in the database; a bank slip or cheque
        // number entered twice is caught here (a split payment's shares carry
        // their original's reference, so only originals count).
        if (code && methodValue !== 'MPESA') {
            const { data: same, error: sameError } = await supabase
                .from('fee_payments')
                .select('receipt_number, amount')
                .eq('school_id', fee.school_id)
                .eq('method', methodValue)
                .eq('reference', code)
                .neq('status', 'CANCELLED')
                .is('split_from_payment_id', null)
                .limit(1);
            if (sameError) throw sameError;
            if (same && same.length > 0) {
                return NextResponse.json({
                    error: `${methodLabel(methodValue)} reference ${code} is already on receipt ${same[0].receipt_number} (KSh ${Number(same[0].amount).toLocaleString()}). If this is a different payment, add the bank’s name to the reference.`,
                }, { status: 409 });
            }
        }

        // Backdating is legitimate (recording an old deposit slip); a future
        // date is always a typo — catch it here instead of polluting the ledger.
        let paidAtValue: string | undefined;
        if (paid_at) {
            const paidAtDate = new Date(paid_at);
            if (isNaN(paidAtDate.getTime())) {
                return NextResponse.json({ error: 'paid_at is not a valid date' }, { status: 400 });
            }
            if (paidAtDate.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
                return NextResponse.json({ error: 'paid_at cannot be in the future' }, { status: 400 });
            }
            paidAtValue = paidAtDate.toISOString();
        }

        const { data, error: insertError } = await supabase
            .from('fee_payments')
            .insert({
                school_id: fee.school_id,
                student_fee_id: id,
                amount: amountValue,
                method: methodValue,
                status: 'COMPLETED',
                paid_at: paidAtValue || new Date().toISOString(),
                notes: notes || null,
                payer_name: payer_name || null,
                phone_number: phone_number || null,
                // Upper case, so "qhk1..." and "QHK1..." are the same receipt to the unique index.
                mpesa_receipt_number: methodValue === 'MPESA' ? code : null,
                reference: methodValue === 'MPESA' ? null : code,
                recorded_by: result.caller.userId,
            })
            .select()
            .single();

        if (insertError) {
            // Usually a payment the Paybill already recorded on its own.
            if (isUniqueViolation(insertError, MPESA_RECEIPT_UNIQUE_INDEX)) {
                return NextResponse.json(
                    { error: writeErrorMessage(insertError, 'That M-Pesa receipt number has already been recorded.') },
                    { status: 409 },
                );
            }
            throw insertError;
        }

        // The DB trigger already rolled paid_amount/status up onto student_fees —
        // return the fresh parent row so the client can update in one round trip.
        const { data: updatedFee } = await supabase
            .from('student_fees')
            .select('id, total_fee, paid_amount, status')
            .eq('id', id)
            .single();

        return NextResponse.json({ data: mapFeePaymentRow(data), fee: updatedFee });
    } catch (err: unknown) {
        return internalError('fee payments', err);
    }
}
