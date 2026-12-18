/**
 * fees.ts
 * Shared fee-status and overdue logic for the Fees module — kept in one
 * place so the admin dashboard, student view, and API routes can never
 * drift out of sync on what "PENDING/PARTIAL/PAID/OVERPAID" or "overdue"
 * actually means.
 */

export type FeeStatus = 'PENDING' | 'PARTIAL' | 'PAID' | 'OVERPAID';

/**
 * A total_fee of 0 (a full waiver/scholarship) means nothing is owed, so it
 * must resolve to PAID rather than PENDING even though paid_amount is also 0.
 */
export function computeFeeStatus(total: number, paid: number): FeeStatus {
    if (total <= 0) return paid > 0 ? 'OVERPAID' : 'PAID';
    if (paid <= 0) return 'PENDING';
    if (paid > total) return 'OVERPAID';
    if (paid >= total) return 'PAID';
    return 'PARTIAL';
}

/** A school day ends at midnight in Kenya, regardless of the device time zone. */
export function isOverdue(dueDate: string | null | undefined, balance: number, now = Date.now()): boolean {
    if (!dueDate || balance <= 0) return false;
    const end = Date.parse(dueDate.slice(0, 10) + 'T23:59:59.999+03:00');
    return Number.isFinite(end) && now > end;
}

/** Accept e.g. 2500, 2,500 and 2500.50. Never silently truncate a mistyped amount. */
export function feeAmount(input: unknown): number | null {
    if (typeof input !== 'string' && typeof input !== 'number') return null;
    const raw = String(input).trim();
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(raw)) return null;
    const value = Number(raw.replaceAll(',', ''));
    return Number.isSafeInteger(Math.round(value * 100)) ? value : null;
}

export function afterPayment(balance: number, amount: number): number {
    return (Math.round(balance * 100) - Math.round(amount * 100)) / 100;
}

/** A credit belongs to its own bill. It must not clear another learner's arrears. */
export function feeSummary(rows: readonly { totalFee: number; paidAmount: number; balance: number; dueDate?: string | null }[]) {
    let billed = 0, received = 0, owed = 0, credit = 0, overdue = 0, late = 0;
    for (const row of rows) {
        billed += Math.round(row.totalFee * 100);
        received += Math.round(row.paidAmount * 100);
        const balance = Math.round(row.balance * 100);
        owed += Math.max(0, balance);
        credit += Math.max(0, -balance);
        if (isOverdue(row.dueDate, balance)) { overdue += balance; late++; }
    }
    return {
        billed: billed / 100, received: received / 100, owed: owed / 100, credit: credit / 100,
        overdue: overdue / 100, late,
        coverage: billed > 0 ? Math.max(0, Math.min(100, Math.round(100 * (billed - owed) / billed))) : null,
    };
}

/**
 * Individual entries in the fee_payments ledger. student_fees.paid_amount
 * and .status are derived from the SUM of COMPLETED rows here by a DB
 * trigger (see supabase/migrations/20260720191758_add_fee_payments_ledger.sql)
 * — every entry point (manual recording, M-Pesa STK Push, M-Pesa C2B
 * confirmation) writes here rather than touching the aggregate directly.
 */
/**
 * What is still owed across fee records. Owed and credit are kept apart: an
 * overpaid term must not hide a term still owing, as a plain sum of balances
 * did on the dashboards.
 */
export function totalOwed(fees: readonly { balance: number }[]): number {
    return fees.reduce((sum, f) => sum + Math.max(0, f.balance || 0), 0);
}

/** Money paid beyond what was billed, across fee records. */
export function totalCredit(fees: readonly { balance: number }[]): number {
    return fees.reduce((sum, f) => sum + Math.max(0, -(f.balance || 0)), 0);
}

export type FeePaymentMethod = 'MPESA' | 'PESAPAL' | 'CASH' | 'BANK' | 'CHEQUE' | 'OTHER';
export type FeePaymentRecordStatus = 'PENDING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';

export const FEE_PAYMENT_METHODS: FeePaymentMethod[] = ['MPESA', 'PESAPAL', 'CASH', 'BANK', 'CHEQUE', 'OTHER'];

export type PaymentProvider = 'NONE' | 'DARAJA' | 'PESAPAL';

/** What a payer's screen does with an online payment's status while it waits. */
export type PaymentWaitStep = 'paid' | 'failed' | 'wait';

/**
 * Whether an online payment's status ends the wait. An M-Pesa prompt that
 * failed (cancelled, wrong PIN) is over. A Pesapal order marked FAILED is
 * not: the payer can retry on the same checkout page and the IPN then
 * records it COMPLETED, so stopping there invited a second payment.
 */
export function paymentWaitStep(status: string | null | undefined, provider: PaymentProvider): PaymentWaitStep {
    if (status === 'COMPLETED') return 'paid';
    if (status === 'CANCELLED' || (status === 'FAILED' && provider !== 'PESAPAL')) return 'failed';
    return 'wait';
}

/** When the wait for an online payment ends with no confirmation. */
export const PAYMENT_UNCONFIRMED_MESSAGE =
    'We haven’t had confirmation yet. If you completed the payment, it will still be recorded — check back in a few minutes before paying again.';

/** When the wait ends on a Pesapal attempt it reported as unsuccessful. */
export const PESAPAL_NOT_CONFIRMED_MESSAGE =
    'Pesapal reported this attempt as unsuccessful. If you retried on the Pesapal page it may still go through — check your fees before paying again.';

export interface FeePayment {
    id: string;
    studentFeeId: string | null;
    receiptNumber: string;
    amount: number;
    method: FeePaymentMethod;
    status: FeePaymentRecordStatus;
    phoneNumber: string | null;
    payerName: string | null;
    mpesaReceiptNumber: string | null;
    mpesaCheckoutRequestId: string | null;
    pesapalOrderTrackingId: string | null;
    pesapalConfirmationCode: string | null;
    pesapalPaymentMethod: string | null;
    unmatchedAccountReference: string | null;
    /** The bank slip or cheque number of a non-cash, non-M-Pesa payment; on a share of a split payment, the original's code. */
    reference: string | null;
    /** Set on each other learner's share of one payment split between learners. */
    splitFromPaymentId: string | null;
    notes: string | null;
    recordedBy: string | null;
    voidedAt: string | null;
    paidAt: string;
    createdAt: string;
}

/** The code a payment is traced by: the M-Pesa or Pesapal code, else the bank slip or cheque number. */
export const paymentCode = (p: { mpesaReceiptNumber: string | null; pesapalConfirmationCode: string | null; reference: string | null }): string | null =>
    p.mpesaReceiptNumber ?? p.pesapalConfirmationCode ?? p.reference ?? null;

/**
 * The reference a payment is traced by, per method: the M-Pesa code, the bank
 * slip or transaction number, the cheque number. Every non-cash payment needs
 * one, so it can be found on the statement, cannot be entered twice, and a
 * reversal or bounced cheque can be traced. Cash has the receipt; Other may
 * carry one.
 */
export const PAYMENT_REFERENCE: Readonly<Partial<Record<FeePaymentMethod, { label: string; placeholder: string; hint: string; required: boolean }>>> = {
    MPESA: { label: 'M-Pesa code', placeholder: 'e.g. QGX7ZZ99AA', hint: 'From the M-Pesa message. It ties the payment to the statement and stops it being entered twice.', required: true },
    BANK: { label: 'Bank slip or transaction number', placeholder: 'e.g. FT24310ABC12', hint: 'From the deposit slip or the bank’s message, so the payment can be found on the bank statement.', required: true },
    CHEQUE: { label: 'Cheque number', placeholder: 'e.g. 004512', hint: 'Kept so a bounced cheque can be traced and voided.', required: true },
    OTHER: { label: 'Reference (optional)', placeholder: 'Any number that traces it', hint: 'A voucher, transfer or bursary letter number, if there is one.', required: false },
};

/** A reference as stored: trimmed, inner spaces gone, upper case (codes are case-blind). */
export const normalizeReference = (reference: string | null | undefined): string | null => {
    const v = (reference ?? '').replace(/\s+/g, '').toUpperCase();
    return v ? v : null;
};

/** M-Pesa transaction codes: ten letters and digits. */
const MPESA_CODE = /^[A-Z0-9]{10}$/;

/** Why a payment's reference will not do, or null when it is fine. */
export function referenceProblem(method: FeePaymentMethod, reference: string | null | undefined): string | null {
    const field = PAYMENT_REFERENCE[method];
    const v = normalizeReference(reference);
    if (!field) return null;
    if (!v) return field.required ? `Enter the ${field.label.toLowerCase()}.` : null;
    if (v.length > 64) return 'That reference is too long.';
    if (method === 'MPESA' && !MPESA_CODE.test(v)) return 'An M-Pesa code is 10 letters and numbers, like QGX7ZZ99AA.';
    return null;
}

export interface SchoolBankAccount {
    id: string;
    bankName: string;
    accountName: string;
    accountNumber: string;
    branch: string | null;
    isPrimary: boolean;
}

/** A school_bank_accounts row as the database returns it. */
export interface SchoolBankAccountRow {
    id: string;
    bank_name: string;
    account_name: string;
    account_number: string;
    branch: string | null;
    is_primary: boolean;
}

export function mapBankAccountRow(a: SchoolBankAccountRow): SchoolBankAccount {
    return {
        id: a.id,
        bankName: a.bank_name,
        accountName: a.account_name,
        accountNumber: a.account_number,
        branch: a.branch,
        isPrimary: a.is_primary,
    };
}

/** A fee_payments row as the database returns it (columns added later may be absent on old rows' reads). */
export interface FeePaymentRow {
    id: string;
    student_fee_id: string | null;
    receipt_number: string;
    amount: number | string;
    method: FeePaymentMethod;
    status: FeePaymentRecordStatus;
    phone_number: string | null;
    payer_name: string | null;
    mpesa_receipt_number: string | null;
    mpesa_checkout_request_id: string | null;
    pesapal_order_tracking_id: string | null;
    pesapal_confirmation_code: string | null;
    pesapal_payment_method: string | null;
    unmatched_account_reference: string | null;
    reference?: string | null;
    split_from_payment_id?: string | null;
    notes: string | null;
    recorded_by: string | null;
    voided_at?: string | null;
    paid_at: string;
    created_at: string;
}

export function mapFeePaymentRow(p: FeePaymentRow): FeePayment {
    return {
        id: p.id,
        studentFeeId: p.student_fee_id,
        receiptNumber: p.receipt_number,
        amount: Number(p.amount),
        method: p.method,
        status: p.status,
        phoneNumber: p.phone_number,
        payerName: p.payer_name,
        mpesaReceiptNumber: p.mpesa_receipt_number,
        mpesaCheckoutRequestId: p.mpesa_checkout_request_id,
        pesapalOrderTrackingId: p.pesapal_order_tracking_id,
        pesapalConfirmationCode: p.pesapal_confirmation_code,
        pesapalPaymentMethod: p.pesapal_payment_method,
        unmatchedAccountReference: p.unmatched_account_reference,
        reference: p.reference ?? null,
        splitFromPaymentId: p.split_from_payment_id ?? null,
        notes: p.notes,
        recordedBy: p.recorded_by,
        voidedAt: p.voided_at ?? null,
        paidAt: p.paid_at,
        createdAt: p.created_at,
    };
}

/** Only manually recorded methods. Pesapal confirms its own transactions. */
export const BATCH_METHODS = ['CASH', 'MPESA', 'BANK', 'CHEQUE', 'OTHER'] as const;
export type BatchMethod = typeof BATCH_METHODS[number];
export interface BatchPaymentInput {
    payNow: string;
    method?: BatchMethod;
    reference: string;
}
export type BatchPayment = { amount: number; method: BatchMethod; reference: string | null; notes: 'Batch entry' };

/** Validate the complete sheet before posting any money. One code belongs to one receipt. */
export function prepareBatchPayments(
    rows: readonly (BatchPaymentInput & { id: string; name: string })[],
    defaultMethod: BatchMethod
): { error: string } | { payments: Map<string, BatchPayment>; total: number } {
    const payments = new Map<string, BatchPayment>();
    const seen = new Map<string, string>();
    let cents = 0;
    for (const row of rows) {
        const amount = row.payNow.trim() === '' ? 0 : feeAmount(row.payNow);
        const method = row.method ?? defaultMethod;
        const reference = method === 'CASH' ? null : normalizeReference(row.reference);
        if (amount === null || (!amount && reference)) return { error: row.name + ' — enter the amount received with up to two decimal places.' };
        if (!amount) continue;
        if (!BATCH_METHODS.includes(method)) return { error: row.name + ' — choose a payment method.' };
        const issue = referenceProblem(method, reference);
        if (issue) return { error: row.name + ' — ' + issue };
        if (reference) {
            const key = method + ':' + reference;
            if (seen.has(key)) return { error: row.name + ' and ' + seen.get(key) + ' have the same reference. Enter it once. For siblings, share the saved receipt.' };
            seen.set(key, row.name);
        }
        cents += Math.round(amount * 100);
        payments.set(row.id, { amount, method, reference, notes: 'Batch entry' });
    }
    return { payments, total: cents / 100 };
}
