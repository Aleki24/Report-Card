import React, { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { afterPayment, BATCH_METHODS, feeAmount, PAYMENT_REFERENCE, prepareBatchPayments, type BatchMethod, type BatchPaymentInput } from '@shared/fees';
import { methodLabel } from '@shared/fee-account';
import { ApiError, useApi, withQuery } from '@/lib/api';
import { useApiQuery } from '@/lib/useApiQuery';
import { useGradeStreams, useTerms } from '@/lib/useSchoolData';
import { formatCurrency } from '@/lib/format';
import { spacing, useTheme } from '@/lib/theme';
import type { StaffFeeRecord } from '@/lib/types';
import { Button, Card, ChipSelect, ErrorBanner, LoadingView, Notice, TextField } from '@/components/ui';

type Bill = StaffFeeRecord & { gradeStreamId: string | null };
type Line = BatchPaymentInput & { id: string; name: string; method: BatchMethod; balance: number };
const methods = BATCH_METHODS.map(value => ({ value, label: methodLabel(value) }));

/** Enter only the receipts in hand, one existing term bill per line. */
export function BatchPayments() {
    const api = useApi();
    const { colors } = useTheme();
    const terms = useTerms();
    const classes = useGradeStreams();
    const [chosen, setChosen] = useState('');
    const term = chosen || terms.activeTermId || '';
    const [stream, setStream] = useState('');
    const [method, setMethod] = useState<BatchMethod>('CASH');
    const [lines, setLines] = useState<Line[]>([]);
    const [saving, setSaving] = useState(false);
    const savingRef = useRef(false);
    const [message, setMessage] = useState<{ tone: 'success' | 'danger'; message: string } | null>(null);
    const bills = useApiQuery<Bill[]>(term && stream ? withQuery('/api/school/fees', { term_id: term }) : null, { private: true });
    const available = (bills.data ?? []).filter(b => b.termId === term && b.gradeStreamId === stream && !lines.some(row => row.id === b.id));
    const update = (id: string, patch: Partial<BatchPaymentInput>) => {
        setMessage(null);
        setLines(prev => prev.map(row => row.id === id ? { ...row, ...patch } : row));
    };
    const prepared = prepareBatchPayments(lines, method);
    const save = async () => {
        if (savingRef.current || 'error' in prepared || !lines.length || prepared.payments.size !== lines.length) return;
        savingRef.current = true;
        setSaving(true);
        setMessage(null);
        const failures: string[] = [];
        let saved = 0;
        try {
            // A disconnected phone may have already sent the payment. Never resubmit it automatically.
            for (const row of lines) {
                try {
                    await api.post('/api/school/fees/' + row.id + '/payments', prepared.payments.get(row.id));
                    saved++;
                } catch (err) {
                    const reason = err instanceof ApiError && err.status >= 400 && err.status < 500
                        ? err.message : 'Check Receipts before entering this payment again.';
                    failures.push(row.name + ' — ' + reason);
                }
            }
            setLines([]);
            bills.refresh();
            setMessage({ tone: failures.length ? 'danger' : 'success', message: [saved + ' of ' + lines.length + ' recorded.', ...failures].join('\n') });
        } finally {
            savingRef.current = false;
            setSaving(false);
        }
    };
    if (terms.error) return <ErrorBanner message={terms.error} onRetry={terms.refresh} />;
    if (classes.error) return <ErrorBanner message={classes.error} onRetry={classes.refresh} />;
    if (terms.loading || classes.loading || saving) return <LoadingView />;
    return <View style={{ gap: spacing.sm }}>
        <Text style={{ color: colors.foreground }}>Batch payments · One receipt per learner</Text>
        {message && <Notice {...message} onDismiss={() => setMessage(null)} />}
        {lines.length === 0 ? <>
            <ChipSelect label="Term" layout="picker" options={terms.terms.map(t => ({ value: t.id, label: [t.name, t.start_date?.slice(0, 4)].filter(Boolean).join(' · ') }))}
                value={term || null} onChange={id => { setChosen(id); setMessage(null); }} />
            <ChipSelect label="Class" layout="picker" options={classes.streams.map(s => ({ value: s.id, label: s.full_name }))}
                value={stream || null} onChange={id => { setStream(id); setMessage(null); }} />
        </> : <Text style={{ color: colors.muted }}>{classes.streams.find(s => s.id === stream)?.full_name} · {terms.terms.find(t => t.id === term)?.name}</Text>}
        {term && stream ? <>
            {bills.error ? <ErrorBanner message={bills.error} onRetry={bills.refresh} /> : bills.loading || bills.refreshing ? <LoadingView /> :
                available.length ? <>
                    <ChipSelect label="Default method for new payments" options={methods} value={method} onChange={setMethod} layout="picker" />
                    <ChipSelect label="Add learner" layout="picker" placeholder="Find a billed learner" value={null}
                        options={available.map(b => ({ value: b.id, label: b.studentName || b.admissionNumber || 'Learner', hint: [b.admissionNumber, formatCurrency(b.balance)].filter(Boolean).join(' · ') }))}
                        onChange={id => {
                            const b = available.find(bill => bill.id === id);
                            if (!b) return;
                            setChosen(term);
                            setMessage(null);
                            setLines(prev => prev.some(row => row.id === id) ? prev : [...prev, {
                                id, name: [b.studentName, b.admissionNumber].filter(Boolean).join(' · ') || 'Learner',
                                balance: b.balance, method, reference: '', payNow: '',
                            }]);
                        }} />
                </> : !lines.length ? <Notice tone="info" message="No bills here. Use Balances → Bill learners to bill the class first." /> : null}
            {lines.map(row => {
                const field = PAYMENT_REFERENCE[row.method];
                const left = afterPayment(row.balance, feeAmount(row.payNow) ?? 0);
                return <Card key={row.id}>
                    <Text style={{color: colors.foreground}}>{row.name}</Text>
                    <TextField label="Amount received (KSh)" keyboardType="decimal-pad" value={row.payNow} onChangeText={payNow => update(row.id, { payNow })} />
                    <ChipSelect label="Payment method" layout="picker" options={methods} value={row.method} onChange={next => {
                        if (next !== row.method) update(row.id, { method: next, reference: '' });
                    }} />
                    {field && <TextField label={field.label} placeholder={field.placeholder} value={row.reference} autoCapitalize="characters"
                        onChangeText={v => update(row.id, { reference: v.toUpperCase() })} />}
                    <Text style={{color: colors.muted}}>{left < 0 ? 'Credit' : 'Balance'} after payment · {formatCurrency(Math.abs(left))}</Text>
                    <Button variant="ghost" label="Remove from batch" onPress={() => setLines(prev => prev.filter(r => r.id !== row.id))} />
                </Card>;
            })}
            {lines.length > 0 && ('error' in prepared ? <Notice tone="danger" message={prepared.error} /> :
                <Button label={'Save ' + lines.length + (lines.length === 1 ? ' payment' : ' payments') + ' · ' + formatCurrency(prepared.total)}
                    disabled={prepared.payments.size !== lines.length || !!bills.error || bills.loading || bills.refreshing} onPress={() => void save()} />)}
        </> : null}
    </View>;
}
