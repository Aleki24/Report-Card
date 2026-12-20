"use client";

import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { Building2, Users, CircleDollarSign, Clock3, RefreshCw, Search, Download, Smartphone } from 'lucide-react';
import ResourceLibrary from '@/components/resources/ResourceLibrary';
import { OwnerNav } from '@/components/platform/OwnerNav';
import { Button } from '@/components/ui/Button';
import { FormField, InputField, TextareaField } from '@/components/ui/FormField';
import { LoadError } from '@/components/ui/LoadError';
import { StatusPill } from '@/components/billing/SubscriptionTab';
import { jsonBody, requestJson } from '@/lib/api-error-message';
import { formatIsoDate } from '@/lib/dates';
import { formatKes, PRICE_PER_TERM } from '@/lib/pricing';
import { OwnerVerification, DirectoryPanel } from '@/components/platform/OwnerDirectory';
import { VERIFY_OWNER } from '@/lib/owner-directory';
import { GRACE_DAYS, ownerTotals, ownerFilters, accountsCsv, filterSchools, roleName, PLATFORM_BILLING_URL, type InvoiceAction, type PaymentInstructions, type PlatformSchoolBilling, type SchoolInvoice } from '@/lib/school-billing';

interface Data { schools: PlatformSchoolBilling[]; instructions: PaymentInstructions }
type Load = { state: 'loading' } | { state: 'ready'; data: Data } | { state: 'error'; message: string } | { state: 'forbidden' } | { state: 'verify' };

/** Where schools pay: the owner's Paybill, till and bank, shown on every unpaid invoice. */
function PaymentDetails({ initial, onSaved }: { initial: PaymentInstructions; onSaved: () => void }) {
    const [form, setForm] = useState(initial);
    const [saving, setSaving] = useState(false);
    const set = (k: keyof PaymentInstructions) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm(f => ({ ...f, [k]: e.target.value }));
    const save = async () => {
        setSaving(true);
        try {
            await requestJson(`${PLATFORM_BILLING_URL}/settings`, jsonBody('PUT', form));
            toast.success('Payment details saved.');
            onSaved();
        } catch (err) { toast.error(err instanceof Error ? err.message : 'Could not save.'); }
        finally { setSaving(false); }
    };
    return (
        <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-sm sm:p-5">
            <h2 className="mb-3 flex items-center gap-2 text-lg font-bold"><Smartphone className="size-4 text-primary" aria-hidden />Where schools pay</h2>
            <p className="mb-5 text-sm text-muted-foreground">These payment instructions appear on every unpaid school invoice.</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <FormField label="Paybill" htmlFor="pb"><InputField id="pb" inputMode="numeric" value={form.paybill} onChange={set('paybill')} /></FormField>
                <FormField label="Account (defaults to school name)" htmlFor="acc"><InputField id="acc" value={form.account} onChange={set('account')} /></FormField>
                <FormField label="Till" htmlFor="till"><InputField id="till" inputMode="numeric" value={form.till} onChange={set('till')} /></FormField>
                <FormField label="Phone for questions" htmlFor="ph"><InputField id="ph" type="tel" value={form.phone} onChange={set('phone')} /></FormField>
                <FormField label="Bank" htmlFor="bank" className="sm:col-span-2 lg:col-span-4"><TextareaField id="bank" rows={2} value={form.bank} onChange={set('bank')} placeholder="Bank, branch, account name and number" /></FormField>
            </div>
            <div className="mt-3 flex justify-end"><Button onClick={() => void save()} disabled={saving}>{saving ? 'Saving…' : 'Save payment details'}</Button></div>
        </section>
    );
}

/** One school's current invoice and the owner's buttons: paid, waive, void. */
function SchoolRow({ school, onDone }: { school: PlatformSchoolBilling; onDone: () => void }) {
    const invoice: SchoolInvoice | null = school.state.kind === 'none' ? null : school.state.invoice;
    const [paying, setPaying] = useState(false);
    const [ref, setRef] = useState('');
    const [amount, setAmount] = useState(String(invoice?.amount ?? 0));
    const [busy, setBusy] = useState(false);
    const act = async (action: InvoiceAction, done: string) => {
        if (!invoice) return;
        setBusy(true);
        try {
            await requestJson(`${PLATFORM_BILLING_URL}/${invoice.id}`, jsonBody('POST', action));
            toast.success(done);
            setPaying(false);
            onDone();
        } catch (err) { toast.error(err instanceof Error ? err.message : 'Could not save.'); }
        finally { setBusy(false); }
    };
    return (
        <li className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-5">
            <div className="flex flex-wrap items-center gap-2">
                <h3 className="min-w-0 flex-1 break-words text-base font-bold">{school.schoolName}</h3>
                <StatusPill state={school.state} />
            </div>
            <p className="text-sm text-muted-foreground">
                {school.learners.toLocaleString()} learners
                {invoice && <> · {invoice.label} · <span className="font-semibold text-foreground">{formatKes(invoice.amount)}</span> · <span className="whitespace-nowrap">due {formatIsoDate(invoice.dueDate, { day: 'numeric', month: 'short' })}</span></>}
            </p>
            {invoice?.status === 'DUE' && !paying && (
                <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => setPaying(true)}>Review payment</Button>
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => window.confirm('Waive this invoice without payment?') && void act({ action: 'waive' }, 'Waived.')}>Waive</Button>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => window.confirm('Void this invoice? It will not be automatically reissued.') && void act({ action: 'void' }, 'Voided.')}>Void</Button>
                </div>
            )}
            {paying && invoice?.status === 'DUE' && (
                <p className="text-sm text-muted-foreground">Verify receipt of {formatKes(invoice.amount)} for {invoice.label} before confirming.</p>
            )}
            {paying && invoice?.status === 'DUE' && (
                <div className="grid gap-2 rounded-xl bg-muted/40 p-3 lg:grid-cols-[minmax(0,1fr)_9rem_auto] sm:items-end">
                    <FormField label="M-Pesa code or bank reference" htmlFor={`ref-${invoice.id}`}><InputField id={`ref-${invoice.id}`} value={ref} onChange={e => setRef(e.target.value)} autoFocus /></FormField>
                    <FormField label="Amount (KES)" htmlFor={`amt-${invoice.id}`}><InputField id={`amt-${invoice.id}`} inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9]/g, ''))} /></FormField>
                    <div className="flex gap-2">
                        <Button variant="ghost" onClick={() => setPaying(false)}>Cancel</Button>
                        <Button disabled={busy || ref.trim().length < 3 || Number(amount) !== invoice.amount} onClick={() => void act({ action: 'paid', payment_ref: ref.trim(), amount: Number(amount) || 0 }, 'Marked paid.')}>Confirm paid</Button>
                    </div>
                </div>
            )}
            {school.invoices.length > 0 && (
                <details className="border-t border-border pt-2 text-sm">
                    <summary className="cursor-pointer font-semibold text-primary">Invoice history ({school.invoices.length})</summary>
                    {school.invoices.map(i => <div key={i.id} className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 p-3">
                        <span>{i.label} · {formatKes(i.paidAmount ?? i.amount)} · {i.status}</span>
                        <span className="break-all text-xs text-muted-foreground">{i.paymentRef} {i.paidAt?.slice(0,10)}</span>
                    </div>)}
                </details>
            )}
        </li>
    );
}

/** The platform owner's billing: where schools pay, and each school's invoice for this term. */
export default function PlatformBillingPage() {
    return <React.Suspense fallback={<div className="skeleton-bone h-64 rounded-2xl" />}><Billing /></React.Suspense>;
}

function Billing() {
    const [load, setLoad] = useState<Load>({ state: 'loading' });
    const reload = useCallback(async () => {
        try {
            const res = await fetch(PLATFORM_BILLING_URL, { cache: 'no-store' });
            if (res.status === 401 || res.status === 403) {
                const reason = await res.json().catch(() => null);
                setLoad({state: reason?.error === VERIFY_OWNER ? 'verify' : 'forbidden'});
                return;
            }
            const body = (await res.json().catch(() => null)) as { data?: Data; error?: string } | null;
            if (!res.ok || !body?.data) throw new Error(body?.error ?? 'Could not load billing.');
            setLoad({ state: 'ready', data: body.data });
        } catch (err) {
            setLoad({ state: 'error', message: err instanceof Error ? err.message : 'Could not load billing.' });
        }
    }, []);
    useEffect(() => { void reload(); }, [reload]);

    const [schoolId, setSchoolId] = useState('');
    const [search, setSearch] = useState('');
    const [filter, setFilter] = useState('all');
    const section = useSearchParams().get('tab');
    const tab = section === 'resources' ? 'Resources' : section === 'users' ? 'Users' : section === 'payments' ? 'Payment details' : 'Subscriptions';
    const schools = load.state === 'ready' ? load.data.schools : [];
    const results = filterSchools(schools, search, filter);
    const summary = ownerTotals(schools);
    const selected = results.find(s => s.schoolId === schoolId);
    const download = () => {
        const url = URL.createObjectURL(new Blob(['\uFEFF', accountsCsv(results)], { type: 'text/csv;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'Skulbase-user-report.csv';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    return (
        <div className="mx-auto w-full max-w-7xl pb-10">
            {load.state === 'loading' && <div className="skeleton-bone h-64 rounded-2xl" />}
            {load.state === 'verify' && <OwnerVerification onVerified={reload} />}
            {load.state === 'forbidden' && <p className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Only the platform owner can see this.</p>}
            {load.state === 'error' && <LoadError title="Couldn't load billing" message={load.message} onRetry={() => void reload()} />}
            {load.state === 'ready' && (
                <div className="flex flex-col gap-4 [&>nav]:mb-1 [&>h1]:mb-0">
                    <OwnerNav active={tab} />
                    {tab === 'Subscriptions' && <>
                        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                            {[
                                {label:'Approved schools', value:schools.length.toLocaleString(), icon:Building2, tone:'bg-primary/10 text-primary'},
                                {label:'User accounts', value:summary.users.toLocaleString(), icon:Users, tone:'bg-violet-500/10 text-violet-600 dark:text-violet-300'},
                                {label:'Collected to date', value:formatKes(summary.collected), icon:CircleDollarSign, tone:'bg-green-500/10 text-green-700 dark:text-green-300'},
                                {label:'Outstanding', value:formatKes(summary.owed), icon:Clock3, tone:'bg-amber-500/10 text-amber-700 dark:text-amber-300'},
                            ].map(({label,value,icon:Icon,tone}) =>
                                <div key={label} className="min-w-0 rounded-2xl border border-border bg-card p-3 shadow-xs sm:p-5">
                                    <dt className="flex flex-col items-start gap-2 text-xs font-medium text-muted-foreground sm:flex-row sm:items-center sm:text-sm">
                                        <span className={'rounded-lg p-1.5 ' + tone}><Icon className="size-4" aria-hidden /></span>{label}
                                    </dt>
                                    <dd className="mt-3 text-lg font-bold tracking-tight tabular-nums [overflow-wrap:anywhere] sm:text-2xl">{value}</dd>
                                </div>)}
                        </dl>
                        <p className="text-sm text-muted-foreground">{formatKes(PRICE_PER_TERM)} per school at the start of each term. Unpaid schools switch to read-only after {GRACE_DAYS} days.</p>
                    </>}
                    {tab === 'Resources' ? <ResourceLibrary owner /> : tab === 'Payment details' ? <PaymentDetails initial={load.data.instructions} onSaved={() => void reload()} /> : <>
                        {tab === 'Users' && selected ? <DirectoryPanel key={selected.schoolId} school={selected} close={() => setSchoolId('')} /> : <>
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                            <h2 className="text-lg font-bold">{tab === 'Users' ? 'School directory' : 'School invoices'}</h2>
                            {tab === 'Subscriptions' && <span className="text-sm text-muted-foreground">{summary.unpaid} unpaid {summary.unpaid === 1 ? 'school' : 'schools'}</span>}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <label className="relative min-w-0 grow basis-full sm:basis-48">
                                <Search aria-hidden className="absolute top-3.5 left-3.5 size-4 text-muted-foreground" />
                                <input type="search" aria-label="Search schools" placeholder="Search schools" className="min-h-11 w-full rounded-xl border border-border bg-card pr-3 pl-10 text-base sm:text-sm" value={search} onChange={e => setSearch(e.target.value)} />
                            </label>
                            <select aria-label="Subscription status" className="min-h-11 min-w-0 flex-auto rounded-xl sm:flex-initial border border-border bg-card px-3 text-sm" value={filter} onChange={e=>setFilter(e.target.value)}>
                                {ownerFilters.map(f=><option key={f.value} value={f.value}>{f.label}</option>)}
                            </select>
                            {tab === 'Users' && <Button className="order-last h-11 w-full rounded-xl sm:order-none sm:w-auto" disabled={!results.length} onClick={download}><Download aria-hidden />Download summary CSV</Button>}
                            <Button className="h-11 rounded-xl bg-card" variant="outline" onClick={() => void reload()}><RefreshCw aria-hidden />Refresh</Button>
                        </div>
                        <p className="text-sm text-muted-foreground" role="status">{results.length} of {schools.length} {schools.length === 1 ? 'school' : 'schools'} · {tab === 'Users' ? ownerTotals(results).active + ' active accounts in selection' : 'Oldest unpaid invoice shown first'}</p>
                        {!results.length && <p className="rounded-xl bg-card p-6 text-center text-sm">No matching schools.</p>}
                        {tab === 'Subscriptions' ? <ul className="grid gap-3">
                            {results.map(s => <SchoolRow key={s.schoolId + (s.state.kind === 'none' ? '' : s.state.invoice.id)} school={s} onDone={() => void reload()} />)}
                        </ul> : <div className="grid items-start gap-4 lg:grid-cols-2">
                            {results.map(s => <section key={s.schoolId} className="min-w-0 rounded-2xl border border-border bg-card p-4 shadow-sm">
                                <h2 className="break-words text-base font-bold">{s.schoolName}</h2>
                                <p className="mt-1 text-sm text-muted-foreground">{ownerTotals([s]).users} accounts · {s.learners} enrolled learners</p>
                                <table className="mt-3 w-full text-right text-xs tabular-nums sm:text-sm"><thead><tr><th className="py-2 text-left">Role</th><th>Active</th><th>Inactive</th><th>Total</th></tr></thead>
                                    <tbody>{s.accounts?.map(a=><tr className="border-t border-border" key={a.role}><td className="py-2 text-left">{roleName(a.role)}</td><td>{a.active}</td><td>{a.total-a.active}</td><td>{a.total}</td></tr>)}</tbody>
                                </table>
                                <div className="mt-3"><Button className="w-full" variant="outline" onClick={() => setSchoolId(s.schoolId)}>View users</Button></div>
                                {!s.accounts?.length && <p className="py-2 text-sm">No accounts yet.</p>}
                            </section>)}
                        </div>}
                        </>}
                    </>}
                </div>
            )}
        </div>
    );
}
