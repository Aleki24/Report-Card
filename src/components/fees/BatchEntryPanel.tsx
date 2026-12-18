"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import { TermSelect, type TermSelectYear } from '@/components/ui';
import { cn } from '@/lib/utils';
import { computeFeeStatus, feeAmount, prepareBatchPayments, BATCH_METHODS, PAYMENT_REFERENCE, type BatchMethod } from '@/lib/fees';
import {
    BATCH_CONCURRENCY, balanceColor, emptyBatchEntry, feeChanged, formatCurrency, methodLabel, runLimited, statusBadge, toStudentOption,
    type BatchEntry, type FeeRecord, type StreamOption, type StudentApiRow, type StudentOption, type TermOption,
} from './feesShared';

interface BatchEntryPanelProps {
    streams: readonly StreamOption[];
    terms: TermOption[];
    years: TermSelectYear[];
    canManageFees: boolean;
    canCollect: boolean;
    initialTerm: string;
    /** Reload the page's fee records after a save. */
    onSaved: () => Promise<void>;
}

/**
 * Bill a whole class for a term and enter money received, in one sheet.
 * Leaving the tab unmounts it, which clears the sheet.
 */
export function BatchEntryPanel({ streams: gradeStreams, terms, years, canManageFees, canCollect, initialTerm, onSaved }: BatchEntryPanelProps) {
    const [batchStream, setBatchStream] = useState('');
    const [batchTerm, setBatchTerm] = useState(initialTerm);
    const [includeExisting, setIncludeExisting] = useState(false);
    const [batchStudents, setBatchStudents] = useState<StudentOption[]>([]);
    const [batchEntries, setBatchEntries] = useState<Record<string, BatchEntry>>({});
    const [batchMethod, setBatchMethod] = useState<BatchMethod>('CASH');
    const [bulkFee, setBulkFee] = useState('');
    const [bulkDue, setBulkDue] = useState('');
    const [batchSaving, setBatchSaving] = useState(false);
    const [batchMsg, setBatchMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

    const messageRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (batchMsg) messageRef.current?.scrollIntoView({ block: 'nearest' });
    }, [batchMsg]);

    // Only the latest class/term load may fill the sheet: a slower earlier
    // response must not overwrite it.
    const batchLoadRef = useRef(0);
    const loadBatchStudents = useCallback(async () => {
        if (!batchStream || !batchTerm) return;
        const requestId = ++batchLoadRef.current;
        try {
            const [res, feeRes] = await Promise.all([
                fetch(`/api/school/data?type=students&grade_stream_id=${encodeURIComponent(batchStream)}`, { cache: 'no-store' }),
                fetch(`/api/school/fees?term_id=${encodeURIComponent(batchTerm)}`, { cache: 'no-store' }),
            ]);
            if (requestId !== batchLoadRef.current) return;
            // A failed fees read would show every learner as not billed yet,
            // and saving would then bill them again.
            if (!res.ok || !feeRes.ok) {
                setBatchStudents([]);
                setBatchEntries({});
                setBatchMsg({ type: 'error', text: 'Could not load this class and its fees. Try again.' });
                return;
            }
            const json: { data?: StudentApiRow[] } = await res.json();
            const feeJson: { data?: FeeRecord[] } = await feeRes.json();
            if (requestId !== batchLoadRef.current) return;
            const mapped = (json.data || [])
                .filter(s => !s.status || s.status === 'ACTIVE')
                .map(toStudentOption)
                .sort((a, b) => a.name.localeCompare(b.name));
            // Matched by student id: admission numbers are optional.
            const byStudent = new Map((feeJson.data || []).filter(f => f.studentId).map(f => [f.studentId as string, f]));
            setBatchStudents(mapped);
            setBatchEntries(Object.fromEntries(mapped.map(s => [s.id, emptyBatchEntry(byStudent.get(s.id) ?? null)])));
        } catch (err) {
            if (requestId !== batchLoadRef.current) return;
            setBatchStudents([]);
            setBatchEntries({});
            console.error('Failed to load batch students:', err);
            setBatchMsg({ type: 'error', text: 'Failed to load students.' });
        }
    }, [batchStream, batchTerm]);

    useEffect(() => {
        if (batchStream && batchTerm) {
            setBatchMsg(null);
            loadBatchStudents();
        }
    }, [batchStream, batchTerm, loadBatchStudents]);

    const updateBatchEntry = (studentId: string, field: 'reference' | 'total' | 'payNow' | 'dueDate' | 'notes', value: string) => {
        setBatchEntries(prev => ({
            ...prev,
            [studentId]: { ...prev[studentId], [field]: value },
        }));
    };

    const setRowMethod = (id: string, method: BatchMethod) => {
        setBatchEntries(prev => ({ ...prev, [id]: { ...prev[id], method, reference: '' } }));
    };

    const resetSheet = () => {
        batchLoadRef.current++;
        setBatchStudents([]);
        setBatchEntries({});
        setIncludeExisting(false);
        setBatchMethod('CASH');
        setBatchMsg(null);
    };

    const applyToAll = (field: 'total' | 'dueDate', value: string) => {
        if (!value) return;
        setBatchEntries(prev => Object.fromEntries(Object.entries(prev).map(([id, e]) => [id, e.existing && !includeExisting ? e : { ...e, [field]: value }])));
    };

    const batchChanges = useMemo(() => {
        const rows = Object.values(batchEntries);
        const fees = rows.filter(feeChanged).length;
        const payments = rows.filter(e => canCollect && Number(e.payNow) > 0);
        return { fees, payments: payments.length, paymentTotal: payments.reduce((sum, e) => sum + Math.round(Number(e.payNow) * 100), 0) / 100 };
    }, [batchEntries, canCollect]);

    const saveBatch = async () => {
        if (batchSaving) return;
        const prepared = prepareBatchPayments(canCollect ? batchStudents.map(s => ({
            ...batchEntries[s.id], id: s.id, name: s.name || s.admission || 'Learner',
        })) : [], batchMethod);
        if ('error' in prepared) {
            setBatchMsg({ type: 'error', text: prepared.error });
            return;
        }
        for (const [id, entry] of Object.entries(batchEntries)) {
            const invalidBill = canManageFees && entry.total !== '' && feeAmount(entry.total) === null;
            if (prepared.payments.has(id) && !entry.existing && !(canManageFees && feeChanged(entry))) {
                setBatchMsg({ type: 'error', text: (batchStudents.find(s => s.id === id)?.name || 'Learner') + ' needs a bill before you can record a payment.' });
                return;
            }
            if (invalidBill) {
                const name = batchStudents.find(s => s.id === id)?.name ?? 'This learner';
                setBatchMsg({ type: 'error', text: name + ' has an invalid fee. Enter 0 or more with up to two decimal places.' });
                return;
            }
        }
        setBatchSaving(true);
        setBatchMsg(null);
        const errors: string[] = [];
        let savedFees = 0;
        let savedPayments = 0;
        const nameOf = (id: string) => batchStudents.find(s => s.id === id)?.name || 'A student';

        // A few at a time: a class of fifty used to send up to a hundred requests at once.
        await runLimited(Object.entries(batchEntries), BATCH_CONCURRENCY, async ([studentId, entry]) => {
            const payment = prepared.payments.get(studentId);
            const saveFee = canManageFees && feeChanged(entry);
            if (!saveFee && !payment) return;

            const total = Number(entry.total);
            let feeId = entry.existing?.id ?? null;
            if (saveFee) {
                try {
                    const res = await fetch('/api/school/fees', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ student_id: studentId, term_id: batchTerm, create_only: !entry.existing, total_fee: total, due_date: entry.dueDate || null, notes: entry.notes || null }),
                    });
                    const body: { data?: { id: string }; error?: string } = await res.json();
                    if (!res.ok || !body.data) {
                        errors.push(`${nameOf(studentId)}: ${body.error || 'fee not saved'}`);
                        return;
                    }
                    feeId = body.data.id;
                    savedFees++;
                } catch {
                    errors.push(`${nameOf(studentId)}: fee not saved`);
                    return;
                }
            }

            if (payment) {
                if (!feeId) {
                    errors.push(`${nameOf(studentId)}: set a fee before recording a payment`);
                    return;
                }
                try {
                    const res = await fetch(`/api/school/fees/${feeId}/payments`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(payment),
                    });
                    if (!res.ok) {
                        const body: { error?: string } = await res.json().catch(() => ({}));
                        errors.push(res.status >= 500
                            ? `${nameOf(studentId)}: status unknown. Check Receipts before trying again.`
                            : `${nameOf(studentId)}: payment not recorded (${body.error || res.status})`);
                        return;
                    }
                    savedPayments++;
                } catch {
                    errors.push(`${nameOf(studentId)}: status unknown. Check Receipts before trying again.`);
                }
            }
        });

        // Always reload: rows that did save now have a new "paid so far", and a
        // stale screen is what let a second save record the same money twice.
        const [refresh] = await Promise.allSettled([onSaved(), loadBatchStudents()]);
        if (refresh.status === 'rejected') errors.push('Refresh Balances to see the latest payments.');
        setBatchSaving(false);

        const summary = `${savedFees} fee record(s) saved, ${savedPayments} payment(s) recorded.`;
        setBatchMsg(errors.length === 0
            ? { type: 'success', text: summary }
            : { type: 'error', text: `${summary}\n${errors.join('\n')}` });
    };

    return (
        <fieldset className="min-w-0" disabled={batchSaving}>
            <div className="mb-4 rounded-2xl border border-border/70 bg-card p-4 shadow-sm sm:p-5">
                <h2 className="font-semibold">Class register</h2>
                {canManageFees && <label className="my-3 flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={includeExisting} onChange={e => setIncludeExisting(e.target.checked)} />
                    Apply the class fee and due date to existing bills too. Leave off to only fill unbilled learners.
                </label>}
                <div className="grid gap-3 md:grid-cols-2">
                    <div>
                        <label htmlFor="batch-class" className="mb-2 block text-xs font-medium text-muted-foreground">Class</label>
                        <select id="batch-class" className="input-field w-full" value={batchStream} disabled={batchSaving} onChange={e => { resetSheet(); setBatchStream(e.target.value); }}>
                            <option value="">Select class…</option>
                            {gradeStreams.map(gs => <option key={gs.id} value={gs.id}>{gs.full_name}</option>)}
                        </select>
                    </div>
                    <div>
                        <label htmlFor="batch-term" className="mb-2 block text-xs font-medium text-muted-foreground">Term</label>
                        <TermSelect id="batch-term" terms={terms} years={years} value={batchTerm} onChange={value => { if (!batchSaving && value !== batchTerm) { resetSheet(); setBatchTerm(value); } }} emptyLabel="Select term…" />
                    </div>
                </div>

                {batchStream && batchTerm && batchStudents.length > 0 && (
                    <div className={cn('mt-4 grid gap-3 border-t border-border/60 pt-4', canManageFees && 'md:grid-cols-3')}>
                        {canManageFees && (<>
                        <div>
                            <label htmlFor="bulk-fee" className="mb-2 block text-xs font-medium text-muted-foreground">Class fee (KSh)</label>
                            <div className="flex gap-2">
                                <input id="bulk-fee" type="number" inputMode="decimal" min="0" step="0.01" className="input-field min-w-0 flex-1" placeholder="e.g. 45000" value={bulkFee} onChange={e => setBulkFee(e.target.value)} />
                                <button type="button" className="btn-secondary h-11 shrink-0" onClick={() => applyToAll('total', bulkFee)} disabled={!bulkFee}>Apply</button>
                            </div>
                        </div>
                        <div>
                            <label htmlFor="bulk-due" className="mb-2 block text-xs font-medium text-muted-foreground">Class due date</label>
                            <div className="flex gap-2">
                                <input id="bulk-due" type="date" className="input-field min-w-0 flex-1" value={bulkDue} onChange={e => setBulkDue(e.target.value)} />
                                <button type="button" className="btn-secondary h-11 shrink-0" onClick={() => applyToAll('dueDate', bulkDue)} disabled={!bulkDue}>Apply</button>
                            </div>
                        </div>
                        </>)}
                        {canCollect && <div>
                            <label htmlFor="batch-method" className="mb-2 block text-xs font-medium text-muted-foreground">Default payment method</label>
                            <select id="batch-method" className="input-field w-full" value={batchMethod} onChange={e => {
                                const method = e.target.value as BatchMethod;
                                setBatchMethod(method);
                                // Changing the default must never relabel a payment already typed.
                                setBatchEntries(prev => Object.fromEntries(Object.entries(prev).map(([id, row]) =>
                                    [id, row.method || (!row.payNow && !row.reference) ? row : { ...row, method: batchMethod }])));
                            }}>
                                {BATCH_METHODS.map(m => <option key={m} value={m}>{methodLabel(m)}</option>)}
                            </select>
                            <p className="mt-1 text-xs text-muted-foreground">Applies to new amounts. Change the method for each learner below.</p>
                        </div>}
                    </div>
                )}

                {batchMsg && (
                    <div ref={messageRef} role={batchMsg.type === 'error' ? 'alert' : 'status'} className={cn('mt-4 scroll-mt-24 rounded-xl border p-3 text-sm whitespace-pre-line', batchMsg.type === 'success' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : 'border-destructive/30 bg-destructive/5 text-destructive')}>
                        {batchMsg.text}
                    </div>
                )}
            </div>

            {!batchStream || !batchTerm ? (
                <div className="rounded-2xl border border-dashed border-border py-12 text-center text-sm text-muted-foreground">
                    Choose a class and a term to load its students.
                </div>
            ) : batchStudents.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border py-12 text-center text-sm text-muted-foreground">
                    No active students in this class.
                </div>
            ) : (
                <>
                    <div className="overflow-hidden rounded-2xl border border-border/70 bg-card">
                        <div className="w-full overflow-x-auto">
                            <table className="data-table">
                                <thead>
                                    <tr>
                                        <th className="min-w-44">Student</th>
                                        <th className="min-w-32">Fee (KSh)</th>
                                        <th className="min-w-28 text-right">Paid so far</th>
                                        <th className="min-w-44">Payment now (KSh)</th>
                                        <th className="min-w-28 text-right">Balance after</th>
                                        <th className="min-w-36">Due date</th>
                                        <th className="min-w-32">Notes</th>
                                        <th>Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {batchStudents.map(s => {
                                        const entry = batchEntries[s.id];
                                        if (!entry) return null;
                                        const method = entry.method ?? batchMethod;
                                        const field = PAYMENT_REFERENCE[method];
                                        const hasTotal = entry.total !== '';
                                        const total = Number(entry.total) || 0;
                                        const paidSoFar = entry.existing?.paidAmount ?? 0;
                                        const paidAfter = paidSoFar + (Number(entry.payNow) || 0);
                                        const balance = total - paidAfter;
                                        const dirty = feeChanged(entry) || Number(entry.payNow) > 0;
                                        return (
                                            <tr key={s.id} className={cn(dirty && 'bg-primary/[0.04]')}>
                                                <td data-label="Student">
                                                    <div className="font-semibold">{s.name}</div>
                                                    <div className="text-[11px] text-muted-foreground">{s.admission || 'No admission no.'}{entry.existing ? '' : ' · not billed yet'}</div>
                                                </td>
                                                <td data-label="Fee (KSh)">
                                                    <input type="number" inputMode="decimal" min="0" step="0.01" className="input-field input-field-sm w-full min-w-24" placeholder="0" aria-label={`Fee for ${s.name}`} value={entry.total} onChange={e => updateBatchEntry(s.id, 'total', e.target.value)} disabled={!canManageFees} />
                                                </td>
                                                <td data-label="Paid so far" className="text-right tabular-nums text-muted-foreground">{paidSoFar.toLocaleString()}</td>
                                                <td data-label="Payment now">
                                                    <div className="grid gap-2">
                                                    <input type="number" inputMode="decimal" min="0" step="0.01" className="input-field input-field-sm w-full min-w-24" placeholder="0" aria-label={`Payment received now for ${s.name}`} value={entry.payNow} onChange={e => updateBatchEntry(s.id, 'payNow', e.target.value)} disabled={!canCollect || (!canManageFees && !entry.existing)} title={!canManageFees && !entry.existing ? 'Not billed yet: the bursar or an admin sets the fee first' : undefined} />
                                                    {canCollect && (Number(entry.payNow) > 0 || entry.reference) && <>
                                                        <select aria-label={`Payment method for ${s.name}`} className="input-field input-field-sm w-full" value={method} onChange={e => setRowMethod(s.id, e.target.value as BatchMethod)}>
                                                            {BATCH_METHODS.map(m => <option key={m} value={m}>{methodLabel(m)}</option>)}
                                                        </select>
                                                        {field && <label className="text-xs font-medium">
                                                            {field.label}
                                                            <input className="input-field input-field-sm mt-1 w-full" placeholder={field.placeholder} autoComplete="off" aria-label={`${field.label} for ${s.name}`} required={field.required}
                                                                value={entry.reference} onChange={e => updateBatchEntry(s.id, 'reference', e.target.value.toUpperCase())} />
                                                        </label>}
                                                    </>}
                                                    </div>
                                                </td>
                                                <td data-label="Balance after" className="text-right font-mono font-semibold tabular-nums" style={{ color: hasTotal ? balanceColor(balance) : undefined }}>
                                                    {hasTotal ? balance.toLocaleString() : '—'}
                                                </td>
                                                <td data-label="Due date">
                                                    <input type="date" className="input-field input-field-sm min-w-32" aria-label={`Due date for ${s.name}`} value={entry.dueDate} onChange={e => updateBatchEntry(s.id, 'dueDate', e.target.value)} disabled={!canManageFees} />
                                                </td>
                                                <td data-label="Notes">
                                                    <input type="text" className="input-field input-field-sm w-full min-w-24" placeholder="Notes" aria-label={`Notes for ${s.name}`} value={entry.notes} onChange={e => updateBatchEntry(s.id, 'notes', e.target.value)} disabled={!canManageFees} />
                                                </td>
                                                <td data-label="Status">{hasTotal ? statusBadge(computeFeeStatus(total, paidAfter)) : '—'}</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Sticky save bar: the table can be long, the button must stay reachable. */}
                    <div className="sticky bottom-20 z-10 mt-4 flex flex-col gap-3 rounded-2xl border border-border/70 bg-card/95 p-3 shadow-lg backdrop-blur sm:flex-row sm:items-center sm:justify-between md:bottom-4">
                        <p className="text-sm text-muted-foreground" aria-live="polite">
                            {batchChanges.fees === 0 && batchChanges.payments === 0
                                ? 'No changes yet.'
                                : `${batchChanges.fees} fee change(s) · ${batchChanges.payments} payment(s) totalling ${formatCurrency(batchChanges.paymentTotal)}`}
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                            <button className="btn-secondary" onClick={loadBatchStudents} disabled={batchSaving}>
                                <RotateCcw className="size-4" aria-hidden="true" />Discard
                            </button>
                            <button className="btn-primary" onClick={saveBatch} disabled={batchSaving || (batchChanges.fees === 0 && batchChanges.payments === 0)}>
                                <Save className="size-4" aria-hidden="true" />{batchSaving ? 'Saving…' : 'Save all'}
                            </button>
                        </div>
                    </div>
                </>
            )}
        </fieldset>
    );
}
