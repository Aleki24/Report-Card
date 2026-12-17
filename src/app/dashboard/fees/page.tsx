"use client";

import PageHeader from '@/components/dashboard/PageHeader';
import React, { Suspense, useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { Plus, Search, Edit3, Trash2, Wallet, LayoutGrid, Upload, FileText, CircleDollarSign, History, Download, Ban, Receipt, Layers, UsersRound, ChartColumn, ScanSearch, BookOpenCheck, Split, HeartPulse } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { toast } from 'sonner';
import { apiErrorMessage } from '@/lib/api-error-message';
import { requestJson, jsonBody } from '@/lib/api-error-message';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { PageTabs, useUrlTab, type PageTab } from '@/components/ui/PageTabs';
import { DataTable, LoadError, TermSelect, type TermSelectYear } from '@/components/ui';
import { FeeAccountDrawer } from '@/components/fees/FeeAccountDrawer';
import { DefaultersPanel, type DefaulterFocus } from '@/components/fees/DefaultersPanel';
import { CollectionsPanel } from '@/components/fees/CollectionsPanel';
import { BatchEntryPanel } from '@/components/fees/BatchEntryPanel';
import { VoidPaymentDialog, type VoidTarget } from '@/components/fees/VoidPaymentDialog';
import { SharePaymentDialog, type ShareTarget } from '@/components/fees/SharePaymentDialog';
import { PaymentsLogPanel } from '@/components/fees/PaymentsLogPanel';
import { DayBookPanel } from '@/components/fees/DayBookPanel';
import { FeesOverviewPanel } from '@/components/fees/FeesOverviewPanel';
import { UnmatchedQueue } from '@/components/fees/reconcile/UnmatchedQueue';
import { StatementReconcile } from '@/components/fees/reconcile/StatementReconcile';
import {
    balanceColor, formatCurrency, methodLabel, statusBadge, timeAgo, todayIso, toStudentOption,
    type FeeRecord, type PendingConfirm, type StreamOption, type StudentApiRow, type StudentOption, type TermOption,
} from '@/components/fees/feesShared';
import Link from 'next/link';
import { feeReceiptUrl, type FeeAccountLearner, type FeeAccountTerm } from '@/lib/fee-account';
import { cn } from '@/lib/utils';
import { findActiveTermId } from '@/lib/term-calendar';
import { isOverdue, feeAmount, feeSummary, afterPayment, FEE_PAYMENT_METHODS, PAYMENT_REFERENCE, paymentCode, referenceProblem, type FeePayment, type FeePaymentMethod } from '@/lib/fees';
import { SCHOOL_TIME_ZONE } from '@/lib/dates';
import { FEATURE_ICONS } from '@/components/ui/featureIcons';



type FeesMode = 'tools' | 'overview' | 'list' | 'payments' | 'reconcile' | 'daybook' | 'batch' | 'defaulters' | 'collections';





const receiptUrl = feeReceiptUrl;



const FEES_TABS: readonly PageTab<FeesMode>[] = [
    { id: 'list', label: 'Balances', icon: Wallet, hue: 'emerald' },
    { id: 'payments', label: 'Receipts', icon: Receipt, hue: 'blue' },
    { id: 'defaulters', label: 'Who owes', icon: UsersRound, hue: 'amber' },
    { id: 'tools', label: 'More', icon: LayoutGrid, hue: 'violet' },
    { id: 'batch', label: 'Class billing & batch entry', icon: Layers, hue: 'violet' },
    { id: 'reconcile', label: 'Match M-Pesa & bank payments', icon: ScanSearch, hue: 'amber' },
    { id: 'daybook', label: 'Close the day', icon: BookOpenCheck, hue: 'teal' },
    { id: 'collections', label: 'Collections report', icon: ChartColumn, hue: 'teal' },
    { id: 'overview', label: 'Term overview', icon: HeartPulse, hue: 'rose' },
];

const DAILY = new Set<FeesMode>(['list', 'payments', 'defaulters', 'tools']);
const TOOL_HINT: Partial<Record<FeesMode, string>> = {
    batch: 'Set fees for a class or enter several payments together.',
    reconcile: 'Match Paybill transactions and statement entries to learners.',
    daybook: 'Check receipts against cash, bank and mobile money totals.',
    collections: 'Compare payments across classes and dates.',
    overview: 'See how this term compares with the previous one.',
};

/** Tabs only finance staff see (school-wide money). */
const FINANCE_ONLY_MODES: ReadonlySet<FeesMode> = new Set<FeesMode>(['overview', 'payments', 'reconcile', 'daybook', 'defaulters', 'collections']);



export default function FeesPage() {
    return (
        <Suspense fallback={<div className="mx-auto h-64 w-full max-w-7xl animate-pulse rounded-2xl bg-muted/40" aria-hidden="true" />}>
            <FeesPageInner />
        </Suspense>
    );
}

function FeesPageInner() {
    const { can, hasModule } = useAuth();
    // Deleting a record and voiding receipts are admin-only on the server.
    // The admin, or staff with a finance duty (bursar, accountant).
    const canViewAll = can('fees.view');
    const canManageFees = can('fees.manage');
    // Recording payments (and matching unmatched Paybill money) is fees.collect:
    // an accountant can, without billing or editing fee records.
    const canCollect = can('fees.collect');
    // Paybill money that could not be matched to a learner, matched on the Reconcile tab.
    const [unmatchedCount, setUnmatchedCount] = useState(0);
    // Bumped when a statement is saved: its unmatched lines join the queue.
    const [queueVersion, setQueueVersion] = useState(0);
    // Bumped when a follow-up is written in a fee account: Who owes shows it.
    const [followUpVersion, setFollowUpVersion] = useState(0);
    // Who owes opened from an overview fix starts on those families (paid nothing, promise broken).
    const [defaultersFocus, setDefaultersFocus] = useState<DefaulterFocus | undefined>(undefined);
    const visibleTabs = useMemo(
        () => FEES_TABS
            .filter(t => t.id === 'batch' ? canManageFees || canCollect :
                t.id === 'tools' ? canViewAll || canManageFees || canCollect : !FINANCE_ONLY_MODES.has(t.id) || canViewAll)
            .map(t => (t.id === 'reconcile' && unmatchedCount > 0 ? { ...t, badge: unmatchedCount } : t)),
        [canViewAll, canManageFees, canCollect, unmatchedCount],
    );
    const [mode, selectMode] = useUrlTab(visibleTabs, 'view');
    const primary = visibleTabs.filter(t => DAILY.has(t.id));
    const active = DAILY.has(mode) ? mode : 'tools';
    const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
    const [confirming, setConfirming] = useState(false);
    const [fees, setFees] = useState<FeeRecord[]>([]);
    const [loading, setLoading] = useState(true);
    // A failed load is not an empty school: it gets its own panel and a retry.
    const [feesError, setFeesError] = useState<string | null>(null);
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [streamFilter, setStreamFilter] = useState('');
    const [selectedTerm, setSelectedTerm] = useState('');
    const [showAddModal, setShowAddModal] = useState(false);
    const [editingFee, setEditingFee] = useState<FeeRecord | null>(null);
    const [students, setStudents] = useState<StudentOption[]>([]);
    const [terms, setTerms] = useState<TermOption[]>([]);
    const [years, setYears] = useState<TermSelectYear[]>([]);
    const [saving, setSaving] = useState(false);

    // Form state
    const [formStudent, setFormStudent] = useState('');
    // Narrows the student picker; hundreds of names in one list is unusable.
    const [formClass, setFormClass] = useState('');
    const [formTerm, setFormTerm] = useState('');
    const [formTotal, setFormTotal] = useState('');
    const [formDueDate, setFormDueDate] = useState('');
    const [formNotes, setFormNotes] = useState('');

    // Batch entry state
    const [gradeStreams, setGradeStreams] = useState<StreamOption[]>([]);

    // Record-payment modal
    const [payingFee, setPayingFee] = useState<FeeRecord | null>(null);
    const [payAmount, setPayAmount] = useState('');
    const [payMethod, setPayMethod] = useState<FeePaymentMethod>('CASH');
    const [payPayerName, setPayPayerName] = useState('');
    const [payPhone, setPayPhone] = useState('');
    // The M-Pesa code, bank slip or cheque number.
    const [payReference, setPayReference] = useState('');
    const [payNotes, setPayNotes] = useState('');
    const [payDate, setPayDate] = useState('');
    const [paySaving, setPaySaving] = useState(false);
    const [payError, setPayError] = useState('');

    // A learner's whole fee account (every term), opened from their row.
    const [account, setAccount] = useState<{ studentId: string; name: string | null } | null>(null);
    const [accountVersion, setAccountVersion] = useState(0);

    // Payment history modal
    const [historyFee, setHistoryFee] = useState<FeeRecord | null>(null);
    const [historyPayments, setHistoryPayments] = useState<FeePayment[]>([]);
    const [historyLoading, setHistoryLoading] = useState(false);

    useEffect(() => {
        if (!canViewAll) return;
        const controller = new AbortController();
        fetch('/api/school/fees/unmatched?suggest=0', { cache: 'no-store', signal: controller.signal })
            .then(r => (r.ok ? r.json() : null))
            .then((j: { data?: unknown[] } | null) => setUnmatchedCount(j?.data?.length ?? 0))
            .catch(() => {});
        return () => controller.abort();
    }, [canViewAll]);


    // Only the latest request may fill the list: an earlier, slower one (all
    // terms, or the previous term) landing last showed another term's records
    // under this term's name.
    const feesRequest = useRef(0);
    const fetchFees = useCallback(async () => {
        const request = ++feesRequest.current;
        try {
            const params = new URLSearchParams();
            if (selectedTerm) params.set('term_id', selectedTerm);
            const res = await fetch(`/api/school/fees?${params}`, { cache: 'no-store' });
            const json: unknown = await res.json().catch(() => null);
            if (request !== feesRequest.current) return;
            if (!res.ok) {
                setFees([]);
                setFeesError(apiErrorMessage(json, 'Could not load fee records.'));
            } else {
                setFees((json as { data?: FeeRecord[] } | null)?.data ?? []);
                setFeesError(null);
            }
        } catch (err) {
            if (request !== feesRequest.current) return;
            console.error('Failed to load fees:', err);
            setFees([]);
            setFeesError('Could not load fee records. Check your connection.');
        }
        setLoading(false);
    }, [selectedTerm]);

    // Wait for the terms, which pick the current one: fetching before that
    // pulled every term's records first.
    const [termsReady, setTermsReady] = useState(false);
    useEffect(() => {
        if (termsReady) void fetchFees();
    }, [fetchFees, termsReady]);

    useEffect(() => {
        (async () => {
            const [tRes, gsRes, yRes] = await Promise.all([
                fetch('/api/school/data?type=terms'),
                fetch('/api/school/data?type=grade_streams'),
                fetch('/api/school/data?type=academic_years'),
            ]);
            const tData: { data?: (TermOption & { start_date: string; end_date: string })[] } = await tRes.json();
            const gsData: { data?: StreamOption[] } = await gsRes.json();
            const yData: { data?: TermSelectYear[] } = await yRes.json();

            if (yData.data) setYears(yData.data);
            if (tData.data) {
                setTerms(tData.data.map(t => ({ id: t.id, name: t.name, academic_year_id: t.academic_year_id })));
                // Auto-select the active term (Kenyan calendar), falling back to the first
                const activeTerm = findActiveTermId(tData.data);
                if (activeTerm) setSelectedTerm(previous => previous || activeTerm);
            }
            if (gsData.data) {
                setGradeStreams(gsData.data);
            }
        })()
            .catch(err => console.error('Failed to load terms:', err))
            .finally(() => setTermsReady(true));
    }, []);

    const filtered = useMemo(() => {
        let result = fees;
        if (search.trim()) {
            const q = search.trim().toLowerCase();
            result = result.filter(f =>
                f.studentName?.toLowerCase().includes(q) ||
                f.admissionNumber?.toLowerCase().includes(q)
            );
        }
        if (statusFilter) {
            result = result.filter(f => f.status === statusFilter);
        }
        if (streamFilter) result = result.filter(f => f.gradeStreamId === streamFilter);
        return result;
    }, [fees, search, statusFilter, streamFilter]);

    // The totals follow the class filter, so a class's collection can be read
    // on its own; search and status only narrow the list.
    const kpiFees = useMemo(() => (streamFilter ? fees.filter(f => f.gradeStreamId === streamFilter) : fees), [fees, streamFilter]);
    const kpi = useMemo(() => feeSummary(kpiFees), [kpiFees]);
    const entered = feeAmount(payAmount);
    const remaining = payingFee && entered ? afterPayment(payingFee.balance, entered) : null;

    // Students who've left the school shouldn't show up as billing targets for new records.
    const activeStudents = useMemo(() => students.filter(s => !s.status || s.status === 'ACTIVE'), [students]);

    // Students who already have a fee record for the term selected in the Add
    // modal — hidden from the picker so a fresh "Add" can't silently clobber
    // an existing balance via the upsert; only reliable when `fees` was
    // loaded for that same term (the common case, since formTerm defaults to
    // the page's selected term). Falls back to showing everyone otherwise.
    const billedStudentsForFormTerm = useMemo(() => {
        if (!formTerm || formTerm !== selectedTerm) return new Set<string>();
        return new Set(fees.map(f => f.studentId).filter((id): id is string => !!id));
    }, [fees, formTerm, selectedTerm]);

    const availableStudentsForAdd = useMemo(
        () => activeStudents.filter(s => !billedStudentsForFormTerm.has(s.id) && (!formClass || s.gradeStreamId === formClass)),
        [activeStudents, billedStudentsForFormTerm, formClass]
    );

    /*
      Every learner in the school, for the Add dialog's picker. It used to load
      with the page, whatever tab was open; now it loads the first time the
      dialog opens.
    */
    const studentsRequested = useRef(false);
    const ensureStudents = () => {
        if (studentsRequested.current) return;
        studentsRequested.current = true;
        fetch('/api/school/data?type=students')
            .then(r => r.ok ? r.json() : Promise.reject())
            .then((json: { data?: StudentApiRow[] }) => setStudents((json.data ?? []).map(toStudentOption)))
            .catch(() => { studentsRequested.current = false; toast.error('Could not load the student list. Try again.'); });
    };

    const openAdd = () => {
        ensureStudents();
        setEditingFee(null);
        setFormStudent('');
        setFormClass(streamFilter);
        setFormTerm(selectedTerm);
        setFormTotal('');
        setFormDueDate('');
        setFormNotes('');
        setShowAddModal(true);
    };

    const openBatch = () => changeMode('batch');

    const openEdit = (fee: FeeRecord) => {
        setEditingFee(fee);
        setFormTotal(String(fee.totalFee));
        setFormDueDate(fee.dueDate || '');
        setFormNotes(fee.notes || '');
        setShowAddModal(true);
    };

    const handleSave = async () => {
        const total = feeAmount(formTotal);
        if (total === null) { toast.error('Enter a valid fee in KSh.'); return; }
        if (!editingFee && (!formStudent || !formTerm)) {
            toast.error('Choose a student and a term.');
            return;
        }
        setSaving(true);
        try {
            const details = {
                total_fee: total,
                due_date: formDueDate || null,
                notes: formNotes || null,
            };
            if (editingFee) {
                await requestJson(`/api/school/fees/${editingFee.id}`, jsonBody('PATCH', details));
            } else {
                await requestJson('/api/school/fees', jsonBody('POST', { student_id: formStudent, term_id: formTerm, create_only: true, ...details }));
            }
            setShowAddModal(false);
            toast.success(editingFee ? 'Fee record updated' : 'Fee record added');
            if (!editingFee && selectedTerm !== formTerm) {
                setLoading(true);
                setSelectedTerm(formTerm);
            } else await fetchFees();
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to save the fee record');
        } finally {
            setSaving(false);
        }
    };

    const runConfirmed = async () => {
        if (!pendingConfirm) return;
        setConfirming(true);
        try {
            await pendingConfirm.run();
            setPendingConfirm(null);
        } finally {
            setConfirming(false);
        }
    };

    const handleDelete = (fee: FeeRecord) => setPendingConfirm({
        title: 'Delete fee record?',
        message: `${fee.studentName ?? 'This student'}'s ${fee.termName} fee record of ${formatCurrency(fee.totalFee)} will be removed.${fee.paidAmount > 0 ? ` ${formatCurrency(fee.paidAmount)} has been paid against it.` : ''}`,
        confirmText: 'Delete record',
        run: async () => {
            try {
                await requestJson(`/api/school/fees/${fee.id}`, { method: 'DELETE' });
                toast.success('Fee record deleted');
                await fetchFees();
            } catch (err) {
                toast.error(err instanceof Error ? err.message : 'Failed to delete the fee record');
            }
        },
    });

    /** Voids a receipt once a reason is given, then refreshes what shows it. */
    const [voiding, setVoiding] = useState<{ payment: VoidTarget; feeId: string; after: () => Promise<unknown> } | null>(null);
    const confirmVoid = (payment: VoidTarget, feeId: string, after: () => Promise<unknown>) => setVoiding({ payment, feeId, after });
    const voidWithReason = async (reason: string) => {
        if (!voiding) return;
        const { payment, feeId, after } = voiding;
        try {
            await requestJson(`/api/school/fees/${feeId}/payments/${payment.id}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }) });
            toast.success(`Receipt ${payment.receiptNumber} voided`);
            setVoiding(null);
            await after();
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to void the payment');
        }
    };

    // ── Record payment ──

    const openPay = (fee: FeeRecord) => {
        setPayingFee(fee);
        setPayAmount(fee.balance > 0 ? String(fee.balance) : '');
        setPayMethod('CASH');
        setPayPayerName('');
        setPayPhone('');
        setPayReference('');
        setPayNotes('');
        setPayDate(todayIso());
        setPayError('');
    };

    /** Pay a term picked in the fee account, which may not be the term on screen. */
    const payFromAccount = (term: FeeAccountTerm, learner: FeeAccountLearner) => {
        const onScreen = fees.find(f => f.id === term.feeId);
        openPay(onScreen ?? {
            id: term.feeId, totalFee: term.billed, paidAmount: term.paid, balance: term.balance, dueDate: term.dueDate ?? '',
            status: term.status, notes: term.notes ?? '', termId: term.termId, termName: term.termName,
            studentName: learner.name, admissionNumber: learner.admissionNumber, studentId: learner.id,
            gradeStreamId: null, className: learner.className, createdAt: '', updatedAt: '',
        });
    };

    const submitPayment = async () => {
        if (!payingFee || !canCollect || paySaving) return;
        const amountValue = entered;
        if (!amountValue) {
            setPayError('Enter the amount received in KSh, with up to two decimal places.');
            return;
        }
        const refProblem = referenceProblem(payMethod, payReference);
        if (refProblem) {
            setPayError(refProblem);
            return;
        }
        setPaySaving(true);
        setPayError('');
        try {
            const res = await fetch(`/api/school/fees/${payingFee.id}/payments`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    amount: amountValue,
                    method: payMethod,
                    payer_name: payPayerName || null,
                    phone_number: payPhone || null,
                    reference: PAYMENT_REFERENCE[payMethod] ? (payReference.trim() || null) : null,
                    notes: payNotes || null,
                    // Only send a backdate; today's payments keep the exact time.
                    paid_at: payDate && payDate !== todayIso() ? payDate : undefined,
                }),
            });
            if (!res.ok) {
                const errData = await res.json();
                setPayError(errData.error || 'Failed to record payment.');
                setPaySaving(false);
                return;
            }
            const saved: { data?: { id?: string; receiptNumber?: string } } = await res.json();
            const paymentId = saved.data?.id;
            toast.success(`Payment of ${formatCurrency(amountValue)} recorded for ${payingFee.studentName ?? 'the student'}`, {
                description: saved.data?.receiptNumber ? `Receipt ${saved.data.receiptNumber}` : undefined,
                action: paymentId ? { label: 'Download receipt', onClick: () => window.open(receiptUrl(paymentId), '_blank', 'noopener') } : undefined,
                duration: 10000,
            });
            setPayingFee(null);
            setAccountVersion(v => v + 1);
            await fetchFees();
        } catch (err) {
            console.error('Record payment failed:', err);
            setPayError('Failed to record payment.');
        }
        setPaySaving(false);
    };

    // ── Payment history ──

    const openHistory = async (fee: FeeRecord) => {
        setHistoryFee(fee);
        setHistoryLoading(true);
        try {
            const res = await fetch(`/api/school/fees/${fee.id}/payments`);
            const json = await res.json();
            setHistoryPayments(json.data || []);
        } catch (err) {
            console.error('Failed to load payment history:', err);
            setHistoryPayments([]);
        }
        setHistoryLoading(false);
    };

    const voidPayment = (payment: FeePayment) => {
        const fee = historyFee;
        if (!fee) return;
        confirmVoid(payment, fee.id, () => Promise.all([openHistory(fee), fetchFees()]));
    };

    // One payment for two children that came in under one child's number: part of it moves to the other.
    const [sharing, setSharing] = useState<ShareTarget | null>(null);
    const afterShare = () => {
        setSharing(null);
        setAccountVersion(v => v + 1);
        void Promise.all([historyFee ? openHistory(historyFee) : Promise.resolve(), fetchFees()]);
    };



    const exportExcel = () => {
        const params = new URLSearchParams();
        if (selectedTerm) params.set('term_id', selectedTerm);
        if (statusFilter) params.set('status', statusFilter);
        if (streamFilter) params.set('grade_stream_id', streamFilter);
        window.location.href = `/api/school/fees/export?${params}`;
    };

    function changeMode(next: FeesMode) {
        if (next !== mode) selectMode(next);
    }

    return (
        <div className="mx-auto w-full max-w-7xl pb-10">
            <PageHeader
                title="Fees"
                eyebrow="Finance"
                icon={FEATURE_ICONS.fees}
                hue="emerald"
                description={mode === 'list' ? (canCollect ? 'Find a learner by name or admission number. Record a payment or open their account for a statement.' : 'Find a learner to see their balance and payment history.') : undefined}
                action={['list', 'payments', 'defaulters'].includes(mode) &&
                <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-end">
                    <label className="col-span-2 flex flex-col gap-1.5 sm:w-56">
                        <span className="text-xs font-medium text-muted-foreground">{mode === 'defaulters' ? 'Term for reminders' : 'Term'}</span>
                        <TermSelect
                            terms={terms}
                            years={years}
                            value={selectedTerm}
                            onChange={v => { if (v !== selectedTerm) { setSelectedTerm(v); setLoading(true); } }}
                            emptyLabel="All terms"
                        />
                    </label>
                    {mode === 'list' && (
                        <button
                            className="btn-secondary h-11"
                            onClick={exportExcel}
                            title="Export the current view to Excel"
                        >
                            <Download className="size-4" aria-hidden="true" />Export
                        </button>
                    )}
                    {canManageFees && mode === 'list' && (
                        <button className="btn-primary h-11" onClick={openAdd}>
                            <Plus className="size-4" aria-hidden="true" />Bill learner
                        </button>
                    )}
                </div>
                }
            />

            {primary.length > 1 && <PageTabs tabs={primary} active={active} onSelect={next => { setDefaultersFocus(undefined); changeMode(next); }} label="Fees views" idPrefix="fees" />}
            {!DAILY.has(mode) && <div className="mb-4 flex flex-wrap items-center gap-3">
                <button type="button" className="btn-secondary" onClick={() => changeMode('tools')}>← All tools</button>
                <h2 className="font-bold">{visibleTabs.find(t => t.id === mode)?.label}</h2>
            </div>}
            {mode === 'tools' && <div className="mb-5 grid gap-3 md:grid-cols-2">
                {visibleTabs.filter(t => !DAILY.has(t.id)).map(({id, label, icon: Icon, badge}) =>
                    <button type="button" key={id} onClick={() => changeMode(id)} className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4 text-left hover:border-primary">
                        <Icon aria-hidden className="mt-1 size-5 shrink-0 text-primary" />
                        <span><strong className="block text-sm">{label} {badge ? '(' + badge + ')' : ''}</strong>
                            <span className="text-sm text-muted-foreground">{TOOL_HINT[id]}</span></span>
                    </button>)}
            </div>}

            {unmatchedCount > 0 && mode !== 'reconcile' && (
                <div role="status" className="mb-4 flex flex-col gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm">
                        <span className="font-semibold">{unmatchedCount} payment{unmatchedCount === 1 ? '' : 's'} waiting to be matched to a learner.</span>{' '}
                    </p>
                    <button type="button" className="btn-secondary w-full shrink-0 sm:w-auto" onClick={() => changeMode('reconcile')}>
                        {canCollect ? 'Match payments' : 'View payments'}
                    </button>
                </div>
            )}

            {/* Fee structures and invoicing, and the payment channels, live on their own pages. */}
            {mode === 'tools' && canManageFees && (
                <nav aria-label="Fee setup" className="-mt-1 mb-4 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                    {hasModule('fee_structures') && <Link href="/dashboard/billing" className="font-medium text-primary hover:underline">Fee structures, invoicing &amp; bursaries →</Link>}
                    <Link href="/dashboard/settings?tab=payments" className="font-medium text-primary hover:underline">M-Pesa, Pesapal &amp; bank accounts →</Link>
                    {hasModule('parent_portal') && <Link href="/dashboard/parent-accounts?tab=class" className="font-medium text-primary hover:underline">Link parents for a class →</Link>}
                </nav>
            )}

            {mode === 'list' && !loading && !feesError && fees.length > 0 && (
                <section className="mb-4 rounded-2xl border border-border bg-card p-4" aria-label="Fee totals">
                    <div className="mb-3 flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
                        <span>{gradeStreams.find(g => g.id === streamFilter)?.full_name ?? 'All classes'} · {kpiFees.length} bills</span>
                        {canManageFees && <button className="font-semibold text-primary" onClick={openBatch}>Bill a class →</button>}
                    </div>
                    <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
                        {[['Billed', kpi.billed], ['Received', kpi.received], ['Still owed', kpi.owed], ['Overdue', kpi.overdue]].map(([label, amount]) =>
                            <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt>
                                <dd className={cn('mt-1 break-words text-lg font-bold tabular-nums', label === 'Received' && 'text-emerald-600', label === 'Overdue' && kpi.late > 0 && 'text-destructive')}>{formatCurrency(Number(amount))}</dd></div>)}
                    </dl>
                    <p className="mt-3 text-xs text-muted-foreground">
                        {kpi.coverage !== null && `${kpi.coverage}% of bills covered · `}{kpi.late} overdue
                        {kpi.credit > 0 && ` · ${formatCurrency(kpi.credit)} held as credit on individual bills`}
                    </p>
                </section>
            )}

            <div role="tabpanel" id="fees-panel" aria-labelledby={primary.length > 1 ? `fees-tab-${active}` : undefined}>
            {mode === 'overview' && <FeesOverviewPanel onGo={target => { setDefaultersFocus(target.focus); changeMode(target.tab); }} />}
            {mode === 'defaulters' && (
                <DefaultersPanel
                    streams={gradeStreams}
                    termId={selectedTerm}
                    canRemind={canManageFees}
                    onOpenAccount={(studentId, name) => setAccount({ studentId, name })}
                    version={followUpVersion}
                    initialFocus={defaultersFocus}
                />
            )}
            {mode === 'collections' && <CollectionsPanel />}
            {mode === 'reconcile' && (
                <div className="flex flex-col gap-6">
                    <UnmatchedQueue key={queueVersion} canAssign={canCollect} canSetAside={canManageFees} onChanged={() => void fetchFees()} onCount={setUnmatchedCount} />
                    <StatementReconcile canCollect={canCollect} onSaved={() => { setQueueVersion(v => v + 1); void fetchFees(); }} />
                </div>
            )}
            {mode === 'daybook' && <DayBookPanel canReview={canManageFees} />}

            {/* ════════════════════════════════════════════ */}
            {/* BATCH ENTRY MODE                           */}
            {/* ════════════════════════════════════════════ */}
            {mode === 'batch' && <BatchEntryPanel initialTerm={selectedTerm} canCollect={canCollect} streams={gradeStreams} terms={terms} years={years} canManageFees={canManageFees} onSaved={fetchFees} />}

            {/* ════════════════════════════════════════════ */}
            {/* PAYMENTS LOG (school-wide transactions)       */}
            {/* ════════════════════════════════════════════ */}
            {mode === 'payments' && (
                <PaymentsLogPanel
                    termId={selectedTerm}
                    canVoid={canManageFees}
                    onChanged={fetchFees}
                    confirmVoid={confirmVoid}
                />
            )}

            {/* ════════════════════════════════════════════ */}
            {/* LIST VIEW                                    */}
            {/* ════════════════════════════════════════════ */}
            {mode === 'list' && (
                <>
                    <section aria-label="Fee filters" className="mb-4 grid grid-cols-2 gap-2 rounded-2xl border border-border/70 bg-card p-3 shadow-sm sm:p-4 md:grid-cols-[minmax(0,1fr)_11rem_13rem]">
                        <div className="relative col-span-2 md:col-span-1">
                            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                            <input
                                type="text"
                                placeholder="Search student or admission no."
                                aria-label="Search fee records"
                                value={search}
                                onChange={e => setSearch(e.target.value)}
                                className="input-field input-icon-left w-full"
                            />
                        </div>
                        <select className="input-field" aria-label="Filter by status" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                            <option value="">All statuses</option>
                            <option value="PENDING">Pending</option>
                            <option value="PARTIAL">Partial</option>
                            <option value="PAID">Paid</option>
                            <option value="OVERPAID">Overpaid</option>
                        </select>
                        <select className="input-field" aria-label="Filter by class" value={streamFilter} onChange={e => setStreamFilter(e.target.value)}>
                            <option value="">All classes</option>
                            {gradeStreams.map(gs => <option key={gs.id} value={gs.id}>{gs.full_name}</option>)}
                        </select>
                        <p className="col-span-2 text-xs text-muted-foreground md:col-span-3" aria-live="polite">
                            {filtered.length === fees.length ? `${fees.length} record(s)` : `${filtered.length} of ${fees.length} record(s)`}
                        </p>
                    </section>

                    {/* ── Empty State / Table ── */}
                    {loading ? (
                        <div className="space-y-2" aria-hidden="true">
                            {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-muted/60" />)}
                        </div>
                    ) : feesError ? (
                        <LoadError
                            title="Fee records did not load"
                            message={feesError}
                            onRetry={() => { setLoading(true); void fetchFees(); }}
                        />
                    ) : fees.length === 0 ? (
                        /* ── Guided Onboarding Empty State ── */
                        <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center">
                            <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-primary/10 flex items-center justify-center">
                                <Wallet size={32} className="text-primary" />
                            </div>
                            <h3 className="text-lg font-bold mb-2">No bills for this selection</h3>
                            <p className={cn('text-sm text-muted-foreground max-w-md mx-auto leading-relaxed', canManageFees && 'mb-8')}>
                                {canManageFees
                                    ? 'Bill one learner or a class for the term. Record each payment as it comes in, including instalments.'
                                    : 'The bursar or an admin bills learners first; payments can be recorded here once a learner has a fee record.'}
                            </p>
                            {canManageFees && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl mx-auto">
                                <button
                                    className="rounded-2xl border border-border/70 bg-card p-5 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-md"
                                    onClick={openAdd}
                                >
                                    <div className="w-10 h-10 rounded-xl bg-primary/15 text-primary flex items-center justify-center mb-3">
                                        <FileText size={20} />
                                    </div>
                                    <h4 className="font-bold text-sm mb-1">Bill one learner</h4>
                                </button>
                                <button
                                    className="rounded-2xl border border-border/70 bg-card p-5 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-md"
                                    onClick={openBatch}
                                >
                                    <div className="w-10 h-10 rounded-xl bg-primary/15 text-primary flex items-center justify-center mb-3">
                                        <Upload size={20} />
                                    </div>
                                    <h4 className="font-bold text-sm mb-1">Bill a class</h4>
                                </button>
                            </div>
                            )}
                        </div>
                    ) : (
                        <DataTable<FeeRecord>
                            columns={[
                                {
                                    key: 'student', header: 'Student',
                                    render: fee => (
                                        <div className="min-w-0">
                                            <div className="truncate text-sm font-semibold">{fee.studentName || '—'}</div>
                                            <div className="text-[11px] text-muted-foreground">{[fee.className, fee.admissionNumber, fee.termName].filter(Boolean).join(' · ')}</div>
                                        </div>
                                    ),
                                },
                                { key: 'expected', header: 'Billed (KSh)', numeric: true, render: fee => fee.totalFee.toLocaleString() },
                                {
                                    key: 'paid', header: 'Paid', numeric: true,
                                    render: fee => (
                                        <span style={{ color: fee.paidAmount > 0 ? 'var(--viz-good)' : undefined }} className={fee.paidAmount > 0 ? '' : 'text-muted-foreground'}>
                                            {fee.paidAmount.toLocaleString()}
                                        </span>
                                    ),
                                },
                                {
                                    key: 'balance', header: 'Balance', numeric: true,
                                    render: fee => (
                                        <span className="font-semibold" style={{ color: balanceColor(fee.balance) }}>
                                            {fee.balance < 0 ? 'Credit ' + formatCurrency(-fee.balance) : fee.balance.toLocaleString()}
                                        </span>
                                    ),
                                },
                                { key: 'status', header: 'Status', render: fee => isOverdue(fee.dueDate, fee.balance) ? <span className="font-semibold text-destructive">Overdue</span> : statusBadge(fee.status) },
                                {
                                    key: 'activity', header: 'Notes & last update', hideOnMobile: true,
                                    render: fee => (
                                        <div className="text-xs text-muted-foreground">
                                            <div>{fee.notes || '—'}</div>
                                            <div className="mt-0.5 text-[11px] opacity-80">{fee.updatedAt ? timeAgo(fee.updatedAt) : ''}</div>
                                        </div>
                                    ),
                                },
                            ]}
                            rows={filtered}
                            rowKey={fee => fee.id}
                            onRowClick={fee => { if (fee.studentId) setAccount({ studentId: fee.studentId, name: fee.studentName }); }}
                            rowActions={fee => (
                                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                                    {canCollect && <button className="btn-primary h-9 rounded-lg px-3 text-xs" onClick={() => openPay(fee)} title="Record a payment" aria-label={`Record payment for ${fee.studentName ?? 'student'}`}><CircleDollarSign className="size-3.5" aria-hidden="true" />Record</button>}
                                    <button className="btn-icon text-muted-foreground hover:text-foreground" onClick={() => openHistory(fee)} title="Payment history" aria-label={`Payment history for ${fee.studentName ?? 'student'}`}><History size={14} /></button>
                                    {canManageFees && <button className="btn-icon text-muted-foreground hover:text-foreground" onClick={() => openEdit(fee)} title="Edit" aria-label={`Edit fee record for ${fee.studentName ?? 'student'}`}><Edit3 size={14} /></button>}
                                    {canManageFees && <button className="btn-icon text-destructive/80 hover:text-destructive" onClick={() => handleDelete(fee)} title="Delete" aria-label={`Delete fee record for ${fee.studentName ?? 'student'}`}><Trash2 size={14} /></button>}
                                </span>
                            )}
                            emptyState={<p className="text-sm">No matching records found for the current filters.</p>}
                        />
                    )}
                </>
            )}
            </div>

            {/* Dialogs live outside the tabs: "Add record" is in the header on every tab. */}
                    <Modal
                        isOpen={showAddModal}
                        onClose={() => setShowAddModal(false)}
                        title={editingFee ? 'Edit bill' : 'Bill a learner'}
                        footer={<>
                            <button className="btn-secondary" onClick={() => setShowAddModal(false)}>Cancel</button>
                            <button className="btn-primary" onClick={handleSave} disabled={saving || !formTotal}>
                                {saving ? 'Saving…' : editingFee ? 'Save changes' : 'Create bill'}
                            </button>
                        </>}
                    >
                        <div className="flex flex-col gap-4">
                            {!editingFee && (
                                <>
                                    <div>
                                        <label htmlFor="fee-term" className="mb-2 block text-xs font-semibold text-muted-foreground">Term *</label>
                                        <TermSelect id="fee-term" terms={terms} years={years} value={formTerm} onChange={v => { setFormTerm(v); setFormStudent(''); }} emptyLabel="Select term…" />
                                    </div>
                                    <div>
                                        <label htmlFor="fee-class" className="mb-2 block text-xs font-semibold text-muted-foreground">Class</label>
                                        <select id="fee-class" value={formClass} onChange={e => { setFormClass(e.target.value); setFormStudent(''); }} className="input-field w-full">
                                            <option value="">All classes</option>
                                            {gradeStreams.map(gs => <option key={gs.id} value={gs.id}>{gs.full_name}</option>)}
                                        </select>
                                    </div>
                                    <div>
                                        <label htmlFor="fee-student" className="mb-2 block text-xs font-semibold text-muted-foreground">Student *</label>
                                        <select
                                            id="fee-student"
                                            value={formStudent}
                                            onChange={e => setFormStudent(e.target.value)}
                                            className="input-field w-full"
                                        >
                                            <option value="">Select student...</option>
                                            {availableStudentsForAdd.map(s => (
                                                <option key={s.id} value={s.id}>{s.name}{s.admission ? ` (${s.admission})` : ''}</option>
                                            ))}
                                        </select>
                                        {billedStudentsForFormTerm.size > 0 && (
                                            <p className="mt-1 text-[11px] text-muted-foreground">
                                                {billedStudentsForFormTerm.size} student(s) already have a record for this term and are hidden here — edit them from the list instead.
                                            </p>
                                        )}
                                    </div>
                                </>
                            )}
                            <div>
                                <label htmlFor="fee-total" className="mb-2 block text-xs font-semibold text-muted-foreground">Total fee (KSh) *</label>
                                <input id="fee-total" type="number" min="0" step="0.01" value={formTotal} onChange={e => setFormTotal(e.target.value)} placeholder="e.g. 50000" className="input-field w-full" />
                                {editingFee && (
                                    <p className="mt-1 text-[11px] text-muted-foreground">
                                        {formatCurrency(editingFee.paidAmount)} paid to date — use <strong>Record Payment</strong> from the list to log a new payment.
                                    </p>
                                )}
                            </div>
                            <div>
                                <label htmlFor="fee-due" className="mb-2 block text-xs font-semibold text-muted-foreground">Due date</label>
                                <input id="fee-due" type="date" value={formDueDate} onChange={e => setFormDueDate(e.target.value)} className="input-field w-full" />
                            </div>
                            <div>
                                <label htmlFor="fee-notes" className="mb-2 block text-xs font-semibold text-muted-foreground">Notes</label>
                                <textarea id="fee-notes" value={formNotes} onChange={e => setFormNotes(e.target.value)} rows={3} placeholder="Optional notes..." className="input-field w-full resize-y" />
                            </div>
                        </div>
                    </Modal>

                    {/* ── A learner's account; before Record payment so that dialog opens over it ── */}
                    <FeeAccountDrawer
                        studentId={account?.studentId ?? null}
                        studentName={account?.name}
                        onClose={() => setAccount(null)}
                        onRecordPayment={canCollect ? payFromAccount : undefined}
                        version={accountVersion}
                        canLinkParents={can('school.manage')}
                        followUps={canViewAll ? { canWrite: canCollect, canRemove: canManageFees, onChanged: () => setFollowUpVersion(v => v + 1) } : undefined}
                    />

                    {/* ── Record Payment ── */}
                    <Modal
                        isOpen={canCollect && !!payingFee}
                        onClose={() => setPayingFee(null)}
                        title="Record payment"
                        footer={<>
                            <button className="btn-secondary" onClick={() => setPayingFee(null)}>Cancel</button>
                            <button className="btn-primary" onClick={submitPayment} disabled={paySaving}>
                                {paySaving ? 'Saving…' : 'Record payment'}
                            </button>
                        </>}
                    >
                        {payingFee && (
                            <div className="flex flex-col gap-4">
                                <div className="rounded-xl bg-muted/40 p-3 text-sm">
                                    <div className="font-semibold">{payingFee.studentName}</div>
                                    <div className="text-xs text-muted-foreground">
                                        {payingFee.admissionNumber} · {payingFee.termName} · Balance {formatCurrency(payingFee.balance)}
                                    </div>
                                </div>
                                <div>
                                    <label htmlFor="pay-amount" className="mb-2 block text-xs font-semibold text-muted-foreground">Amount received (KSh) *</label>
                                    <input id="pay-amount" type="text" inputMode="decimal" value={payAmount} onChange={e => setPayAmount(e.target.value)} className="input-field w-full" />
                                    {remaining !== null && <p role="status" className="mt-2 rounded-lg bg-muted px-3 py-2 text-sm font-semibold">
                                        {remaining === 0 ? 'Paid in full after this payment' : remaining > 0 ? 'Balance after payment · ' + formatCurrency(remaining) : 'Credit after payment · ' + formatCurrency(-remaining)}
                                    </p>}
                                </div>
                                <div>
                                    <label htmlFor="pay-date" className="mb-2 block text-xs font-semibold text-muted-foreground">Date paid</label>
                                    <input id="pay-date" type="date" value={payDate} max={todayIso()} onChange={e => setPayDate(e.target.value)} className="input-field w-full" />
                                    <p className="mt-1 text-[11px] text-muted-foreground">Change it when recording an older deposit slip or M-Pesa message.</p>
                                </div>
                                <div>
                                    <label htmlFor="pay-method" className="mb-2 block text-xs font-semibold text-muted-foreground">Payment method</label>
                                    <select id="pay-method" value={payMethod} onChange={e => { setPayMethod(e.target.value as FeePaymentMethod); setPayReference(''); setPayError(''); }} className="input-field w-full">
                                        {FEE_PAYMENT_METHODS.map(m => (
                                            <option key={m} value={m}>{methodLabel(m)}</option>
                                        ))}
                                    </select>
                                </div>
                                {PAYMENT_REFERENCE[payMethod] && (
                                    <div>
                                        <label htmlFor="pay-ref" className="mb-2 block text-xs font-semibold text-muted-foreground">{PAYMENT_REFERENCE[payMethod].label}</label>
                                        <input
                                            id="pay-ref" type="text" autoCapitalize="characters" autoComplete="off" spellCheck={false}
                                            value={payReference} onChange={e => setPayReference(e.target.value)}
                                            placeholder={PAYMENT_REFERENCE[payMethod].placeholder} required={PAYMENT_REFERENCE[payMethod].required}
                                            className="input-field w-full font-mono uppercase placeholder:font-sans placeholder:normal-case"
                                        />
                                        <p className="mt-1 text-[11px] text-muted-foreground">{PAYMENT_REFERENCE[payMethod].hint}</p>
                                    </div>
                                )}
                                <div>
                                    <label htmlFor="pay-payer" className="mb-2 block text-xs font-semibold text-muted-foreground">Paid by (optional)</label>
                                    <input id="pay-payer" type="text" value={payPayerName} onChange={e => setPayPayerName(e.target.value)} placeholder="Guardian name" className="input-field w-full" />
                                </div>
                                <div>
                                    <label htmlFor="pay-phone" className="mb-2 block text-xs font-semibold text-muted-foreground">Phone (optional)</label>
                                    <input id="pay-phone" type="tel" inputMode="tel" value={payPhone} onChange={e => setPayPhone(e.target.value)} placeholder="07XXXXXXXX" className="input-field w-full" />
                                </div>
                                <div>
                                    <label htmlFor="pay-notes" className="mb-2 block text-xs font-semibold text-muted-foreground">Notes</label>
                                    <textarea id="pay-notes" value={payNotes} onChange={e => setPayNotes(e.target.value)} rows={2} className="input-field w-full resize-y" />
                                </div>
                                {payError && <p role="alert" className="text-sm text-destructive">{payError}</p>}
                            </div>
                        )}
                    </Modal>

                    {/* ── Payment History ── */}
                    <Modal isOpen={!!historyFee} onClose={() => setHistoryFee(null)} title="Payment history" size="lg">
                        {historyFee && (
                            <div>
                                <div className="mb-4 flex flex-col gap-3 rounded-xl bg-muted/40 p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                                    <div>
                                        <div className="font-semibold">{historyFee.studentName}</div>
                                        <div className="text-xs text-muted-foreground">
                                            {[historyFee.className, historyFee.admissionNumber, historyFee.termName].filter(Boolean).join(' · ')} · {formatCurrency(historyFee.paidAmount)} of {formatCurrency(historyFee.totalFee)} paid
                                        </div>
                                    </div>
                                    <button className="btn-primary h-9 shrink-0 text-xs" onClick={() => { const fee = historyFee; setHistoryFee(null); openPay(fee); }}>
                                        <CircleDollarSign className="size-3.5" aria-hidden="true" />Record payment
                                    </button>
                                </div>
                                {historyLoading ? (
                                    <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p>
                                ) : historyPayments.length === 0 ? (
                                    <p className="py-8 text-center text-sm text-muted-foreground">No payments recorded yet.</p>
                                ) : (
                                    <div className="overflow-hidden rounded-xl border border-border/70">
                                        <div className="w-full overflow-x-auto">
                                          <table className="data-table">
                                              <thead>
                                                  <tr>
                                                      <th>Receipt</th>
                                                      <th>Date</th>
                                                      <th>Method</th>
                                                      <th>Reference</th>
                                                      <th>Amount</th>
                                                      <th>Status</th>
                                                      <th />
                                                  </tr>
                                              </thead>
                                              <tbody>
                                                  {historyPayments.map(p => (
                                                      <tr key={p.id}>
                                                          <td data-label="Receipt" className="font-mono text-xs">{p.receiptNumber}</td>
                                                          <td data-label="Date" className="text-xs">{new Date(p.paidAt).toLocaleDateString('en-GB', { timeZone: SCHOOL_TIME_ZONE })}</td>
                                                          <td data-label="Method">{methodLabel(p.method)}</td>
                                                          <td data-label="Reference" className="font-mono text-xs">{paymentCode(p) ?? '—'}</td>
                                                          <td data-label="Amount" className="font-semibold">{formatCurrency(p.amount)}</td>
                                                          <td data-label="Status">
                                                              {statusBadge(p.status)}
                                                          </td>
                                                          <td data-label="" className="whitespace-nowrap text-right">
                                                              {p.status === 'COMPLETED' && (
                                                                  <>
                                                                      <a
                                                                          className="btn-icon text-muted-foreground hover:text-foreground"
                                                                          href={receiptUrl(p.id)}
                                                                          target="_blank"
                                                                          rel="noreferrer"
                                                                          title="Download Receipt"
                                                                      >
                                                                          <Receipt size={14} />
                                                                      </a>
                                                                      {canManageFees && !p.splitFromPaymentId && (
                                                                          <button
                                                                              className="btn-icon text-muted-foreground hover:text-foreground"
                                                                              onClick={() => setSharing({ id: p.id, receiptNumber: p.receiptNumber, amount: p.amount, code: paymentCode(p) })}
                                                                              title="Share with a brother or sister" aria-label={`Share receipt ${p.receiptNumber} with another learner`}
                                                                          >
                                                                              <Split size={14} />
                                                                          </button>
                                                                      )}
                                                                      {canManageFees && (
                                                                          <button className="btn-icon text-destructive/80 hover:text-destructive" onClick={() => voidPayment(p)} title="Void Payment">
                                                                              <Ban size={14} />
                                                                          </button>
                                                                      )}
                                                                  </>
                                                              )}
                                                          </td>
                                                      </tr>
                                                  ))}
                                              </tbody>
                                          </table>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </Modal>

            <VoidPaymentDialog payment={voiding?.payment ?? null} onClose={() => setVoiding(null)} onVoid={voidWithReason} />
            <SharePaymentDialog payment={sharing} onClose={() => setSharing(null)} onShared={afterShare} />

            <ConfirmDialog
                isOpen={pendingConfirm !== null}
                onClose={() => { if (!confirming) setPendingConfirm(null); }}
                onConfirm={() => void runConfirmed()}
                title={pendingConfirm?.title ?? ''}
                message={pendingConfirm?.message ?? ''}
                confirmText={pendingConfirm?.confirmText}
                variant="danger"
                loading={confirming}
            />
        </div>
    );
}
