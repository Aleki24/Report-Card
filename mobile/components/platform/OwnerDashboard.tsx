import React, { useEffect, useState } from 'react';
import { File, Paths } from 'expo-file-system';
import { saveToDevice } from '@/lib/saveFile';
import { Alert, Text, View } from 'react-native';
import { useApi } from '@/lib/api';
import { useApiQuery } from '@/lib/useApiQuery';
import { errorMessage, formatDate } from '@/lib/format';
import { fonts, makeStyles, spacing } from '@/lib/theme';
import { BackLink, Badge, Button, ButtonRow, Card, EmptyState, ErrorBanner, LoadingView, Notice, Screen, ScreenHeader, SectionLabel, ScrollTabs, SegmentedTabs, TextField } from '@/components/ui';
import { VERIFY_OWNER } from '@shared/owner-directory';
import { DirectoryPanel, OwnerVerification } from './OwnerDirectory';
import { formatKes } from '@shared/pricing';
import {
    accountsCsv, filterSchools, ownerFilters, ownerTotals, roleName, PLATFORM_BILLING_URL, STATE_COPY, type InvoiceAction, type PaymentInstructions, type PlatformSchoolBilling, type SchoolInvoice,
} from '@shared/school-billing';

interface Data { schools: PlatformSchoolBilling[]; instructions: PaymentInstructions }
type Message = { tone: 'success' | 'danger'; text: string } | null;
const BADGE = { good: 'success', warn: 'warning', bad: 'danger', muted: 'default' } as const;

/** Where schools pay: the owner's Paybill, till and bank, shown on every unpaid invoice. */
function PaymentDetails({ initial, onSaved, onMessage }: { initial: PaymentInstructions; onSaved: () => void; onMessage: (m: Message) => void }) {
    const api = useApi();
    const [form, setForm] = useState(initial);
    const [saving, setSaving] = useState(false);
    useEffect(() => setForm(initial), [initial]);
    const set = (k: keyof PaymentInstructions) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
    const save = async () => {
        setSaving(true);
        try {
            await api.put(`${PLATFORM_BILLING_URL}/settings`, form);
            onMessage({ tone: 'success', text: 'Payment details saved.' });
            onSaved();
        } catch (err) {
            onMessage({ tone: 'danger', text: errorMessage(err, 'Could not save') });
        } finally {
            setSaving(false);
        }
    };
    return (
        <Card>
            <TextField label="Paybill" value={form.paybill} onChangeText={set('paybill')} keyboardType="number-pad" />
            <TextField label="Account (blank: school name)" value={form.account} onChangeText={set('account')} />
            <TextField label="Till" value={form.till} onChangeText={set('till')} keyboardType="number-pad" />
            <TextField label="Phone for questions" value={form.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
            <TextField label="Bank" value={form.bank} onChangeText={set('bank')} placeholder="Bank, branch, account name and number" multiline />
            <Button label="Save" onPress={save} loading={saving} block />
        </Card>
    );
}

/** One school's current invoice and the owner's buttons: paid, waive, void. */
function SchoolRow({ school, onDone, onMessage }: { school: PlatformSchoolBilling; onDone: () => void; onMessage: (m: Message) => void }) {
    const styles = useStyles();
    const api = useApi();
    const invoice: SchoolInvoice | null = school.state.kind === 'none' ? null : school.state.invoice;
    const [history, setHistory] = useState(false);
    const [paying, setPaying] = useState(false);
    const [ref, setRef] = useState('');
    const [amount, setAmount] = useState(String(invoice?.amount ?? 0));
    const [busy, setBusy] = useState(false);
    const copy = STATE_COPY[school.state.kind];

    const act = async (action: InvoiceAction, done: string) => {
        if (!invoice) return;
        setBusy(true);
        try {
            await api.post(`${PLATFORM_BILLING_URL}/${invoice.id}`, action);
            onMessage({ tone: 'success', text: `${school.schoolName}: ${done}` });
            setPaying(false);
            onDone();
        } catch (err) {
            onMessage({ tone: 'danger', text: errorMessage(err, 'Could not save') });
        } finally {
            setBusy(false);
        }
    };

    return (
        <Card style={{ marginBottom: spacing.sm }}>
            <View style={styles.head}>
                <Text style={styles.name} numberOfLines={1}>{school.schoolName}</Text>
                <Badge label={copy.label} variant={BADGE[copy.tone]} />
            </View>
            <Text style={styles.sub}>
                {school.learners.toLocaleString()} learners
                {invoice ? ` · ${invoice.label} · ${formatKes(invoice.amount)} · due ${formatDate(invoice.dueDate, { day: 'numeric', month: 'short' })}` : ''}
            </Text>
            {invoice?.status === 'DUE' && !paying ? (
                <ButtonRow>
                    <Button size="sm" label="Review payment" onPress={() => setPaying(true)} />
                    <Button size="sm" variant="secondary" label="Waive" disabled={busy} onPress={() => Alert.alert('Waive invoice?', school.schoolName + ' · ' + invoice.label, [{text:'Cancel',style:'cancel'},{text:'Confirm',onPress:()=>void act({ action: 'waive' }, 'waived.')}])} />
                    <Button size="sm" variant="ghost" label="Void" disabled={busy} onPress={() => Alert.alert('Void invoice?', school.schoolName + ' · ' + invoice.label, [{text:'Cancel',style:'cancel'},{text:'Confirm',onPress:()=>void act({ action: 'void' }, 'voided.')}])} />
                </ButtonRow>
            ) : null}
            {paying && invoice?.status === 'DUE' ? (
                <View style={styles.pay}>
                    <Text style={styles.sub}>Check that you received {formatKes(invoice.amount)} for {invoice.label}.</Text>
                    <TextField label="M-Pesa code or bank reference" value={ref} onChangeText={setRef} autoCapitalize="characters" />
                    <TextField label="Amount (KES)" value={amount} onChangeText={(t) => setAmount(t.replace(/[^0-9]/g, ''))} keyboardType="number-pad" />
                    <ButtonRow>
                        <Button size="sm" variant="ghost" label="Cancel" onPress={() => setPaying(false)} />
                        <Button size="sm" label="Confirm paid" loading={busy} disabled={ref.trim().length < 3 || Number(amount) !== invoice.amount} onPress={() => void act({ action: 'paid', payment_ref: ref.trim(), amount: Number(amount) || 0 }, 'marked paid.')} />
                    </ButtonRow>
                </View>
            ) : null}
            {school.invoices.length ? <Button variant="ghost" size="sm" label={history ? 'Hide history' : 'Invoice history'} onPress={() => setHistory(!history)} /> : null}
            {history && school.invoices.map(i => <Text key={i.id} style={styles.sub}>{i.label} · {formatKes(i.paidAmount ?? i.amount)} · {i.status} {i.paymentRef} {i.paidAt?.slice(0,10)}</Text>)}
        </Card>
    );
}

/** The web's School billing, for the platform owner: where schools pay, and each school's invoice this term. */
const sections = [{value:'billing',label:'Subscriptions'},{value:'users',label:'Users'},{value:'details',label:'Payment details'}];

export function OwnerDashboard({ controls }: { controls?: React.ReactNode }) {
    const styles = useStyles();
    const query = useApiQuery<Data>(PLATFORM_BILLING_URL, { private: true });
    const [message, setMessage] = useState<Message>(null);
    const data = query.data;
    const [tab,setTab] = useState('billing');
    const [filter,setFilter] = useState('all');
    const [schoolId,setSchoolId] = useState('');
    const [search,setSearch] = useState('');
    const schools = data?.schools ?? [];
    const results = filterSchools(schools,search,filter);
    const totals = ownerTotals(schools);
    const selected = results.find(s=>s.schoolId===schoolId);
    const download = async () => {
        const file = new File(Paths.cache, 'Skulbase-users-' + Date.now() + '.csv');
        try {
            file.write('\uFEFF' + accountsCsv(results));
            await saveToDevice(file, file.name, 'text/csv');
        } catch (err) {
            setMessage({tone:'danger',text:errorMessage(err,'Could not export report')});
        } finally {
            if (file.exists) file.delete();
        }
    };

    return (
        <Screen onRefresh={query.refresh} refreshing={query.refreshing}>
            {controls ?? <BackLink />}
            <ScreenHeader title="Owner dashboard" />
            {message ? <Notice tone={message.tone} message={message.text} onDismiss={() => setMessage(null)} /> : null}
            {query.error === VERIFY_OWNER ? <OwnerVerification onVerified={query.reload} /> : query.error ? (
                <ErrorBanner message={query.error} onRetry={query.reload} />
            ) : !data ? (
                <LoadingView />
            ) : (
                <>
                    <Card style={{marginBottom:spacing.md}}>
                        <Text style={styles.name}>{schools.length} schools · {totals.users} accounts</Text>
                        <Text style={styles.sub}>{formatKes(totals.collected)} collected to date</Text>
                        <Text style={styles.sub}>{totals.unpaid} unpaid schools · {formatKes(totals.owed)} owed</Text>
                        <Text style={styles.sub}>Due at term opening · 14 days before read-only access</Text>
                    </Card>
                    <SegmentedTabs tabs={sections} value={tab} onChange={t=>{setSchoolId('');setTab(t);}} />
                    {tab==='users' && selected ? <DirectoryPanel key={selected.schoolId} school={selected} close={()=>setSchoolId('')} /> : tab === 'details' ? <>
                        <SectionLabel>Where schools pay</SectionLabel>
                        <PaymentDetails initial={data.instructions} onSaved={query.refresh} onMessage={setMessage} />
                    </> : <>
                        <TextField label="Search schools" value={search} onChangeText={setSearch} />
                        <ScrollTabs tabs={ownerFilters} value={filter} onChange={setFilter} />
                        <Text style={styles.total}>{results.length} schools · {ownerTotals(results).active} active accounts</Text>
                        {tab==='users' && <Button label="Download summary CSV" disabled={!results.length} onPress={()=>void download()} />}
                        {!results.length && <EmptyState title="No matching schools" />}
                        {results.map(s => tab==='billing' ?
                            <SchoolRow key={s.schoolId + (s.state.kind==='none' ? '' : s.state.invoice.id)} school={s} onDone={query.refresh} onMessage={setMessage} /> :
                            <Card key={s.schoolId} style={{marginTop:spacing.sm}}>
                                <Text style={styles.name}>{s.schoolName}</Text>
                                <Text style={styles.total}>{ownerTotals([s]).users} accounts · {s.learners} enrolled learners</Text>
                                {s.accounts?.map(a=><Text key={a.role} style={styles.sub}>{roleName(a.role)} · {a.active} active · {a.total-a.active} inactive</Text>)}
                                <Button size="sm" label="View users" onPress={()=>setSchoolId(s.schoolId)} />
                            </Card>)}
                    </>}
                </>
            )}
        </Screen>
    );
}

const useStyles = makeStyles((colors) => ({
    head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    name: { flex: 1, fontSize: 15, fontFamily: fonts.bold, color: colors.foreground },
    sub: { fontSize: 13, fontFamily: fonts.regular, color: colors.muted, marginTop: 4 },
    pay: { marginTop: spacing.sm, padding: spacing.sm, borderRadius: 12, backgroundColor: colors.mutedBg },
    total: { fontSize: 13, fontFamily: fonts.semibold, color: colors.foreground, marginBottom: spacing.sm },
}));
