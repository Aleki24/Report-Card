import React, { useEffect, useState } from 'react';
import { File, Paths } from 'expo-file-system';
import { saveToDevice } from '@/lib/saveFile';
import { Alert, Pressable, Text, View } from 'react-native';
import { useApi } from '@/lib/api';
import { useApiQuery } from '@/lib/useApiQuery';
import { errorMessage, formatDate } from '@/lib/format';
import { pageTitle, fonts, makeStyles, spacing, useTheme } from '@/lib/theme';
import { BackLink, Badge, Button, ButtonRow, Card, EmptyState, ErrorBanner, LoadingView, Notice, Screen, SectionLabel, ScrollTabs, TextField } from '@/components/ui';
import { VERIFY_OWNER } from '@shared/owner-directory';
import { DirectoryPanel, OwnerVerification } from './OwnerDirectory';
import { ResourceLibrary } from '@/components/resources/ResourceLibrary';
import { BookOpen, Building2, CircleDollarSign, ClipboardCheck, Clock3, ReceiptText, Users, WalletCards } from 'lucide-react-native';
import { OwnerApprovals } from './OwnerApprovals';
import { formatKes, PRICE_PER_TERM } from '@shared/pricing';
import {
    GRACE_DAYS, accountsCsv, filterSchools, ownerFilters, ownerTotals, roleName, PLATFORM_BILLING_URL, STATE_COPY, type InvoiceAction, type PaymentInstructions, type PlatformSchoolBilling, type SchoolInvoice,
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
            <TextField label="Account (defaults to school name)" value={form.account} onChangeText={set('account')} />
            <TextField label="Till" value={form.till} onChangeText={set('till')} keyboardType="number-pad" />
            <TextField label="Phone for questions" value={form.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
            <TextField label="Bank" value={form.bank} onChangeText={set('bank')} placeholder="Bank, branch, account name and number" multiline />
            <Button label="Save payment details" onPress={save} loading={saving} block />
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
                <Text style={[styles.name, { flex: 1 }]}>{school.schoolName}</Text>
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

const sections = [
    { value: 'billing', label: 'Subscriptions', icon: ReceiptText },
    { value: 'users', label: 'Users', icon: Users },
    { value: 'resources', label: 'Resources', icon: BookOpen },
    { value: 'approvals', label: 'Approvals', icon: ClipboardCheck },
    { value: 'details', label: 'Payment details', icon: WalletCards },
] as const;
type Section = typeof sections[number]['value'];

export function OwnerDashboard({ controls, initialTab = 'billing' }: { controls?: React.ReactNode; initialTab?: Section }) {
    const styles = useStyles();
    const { colors } = useTheme();
    const [tab, setTab] = useState<Section>(initialTab);
    // Approvers can have access to the queue without having billing access.
    const query = useApiQuery<Data>(tab === 'approvals' ? null : PLATFORM_BILLING_URL, { private: true });
    const [message, setMessage] = useState<Message>(null);
    const data = query.data;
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
        <Screen key={tab + schoolId} onRefresh={tab === 'approvals' || tab === 'resources' ? undefined : query.refresh} refreshing={query.refreshing}>
            <View style={styles.bar}>
                <Text style={styles.brand}>Skul<Text style={{color:colors.success}}>base</Text>  <Text style={styles.owner}>Owner</Text></Text>
                {controls ?? <BackLink />}
            </View>
            {tab === 'approvals' || (data && !query.error) ? <>
                <Text accessibilityRole="header" style={styles.title}>Owner dashboard</Text>
                <View style={styles.nav}>
                    {sections.map(({value, label, icon: Icon}) => {
                        const active = tab === value;
                        return <Pressable key={value} accessibilityRole="tab" accessibilityState={{selected:active}}
                            onPress={() => { setMessage(null); setSchoolId(''); setTab(value); }}
                            style={[styles.tab, active && styles.selected]}>
                            <Icon size={16} color={active ? colors.white : colors.muted} />
                            <Text style={[styles.tabLabel, active && styles.selectedText]}>{label}</Text>
                        </Pressable>;
                    })}
                </View>
            </> : null}
            {message ? <Notice tone={message.tone} message={message.text} onDismiss={() => setMessage(null)} /> : null}
            {tab === 'approvals' ? <OwnerApprovals /> : query.error === VERIFY_OWNER ? <OwnerVerification onVerified={query.reload} /> : query.error ? (
                <ErrorBanner message={query.error} onRetry={query.reload} />
            ) : !data ? (
                <LoadingView />
            ) : (
                <>
                    {tab === 'billing' && <>
                        <View style={styles.grid}>
                            {[
                                {label:'Approved schools',value:schools.length,icon:Building2,color:colors.primary},
                                {label:'User accounts',value:totals.users,icon:Users,color:colors.primary},
                                {label:'Collected to date',value:formatKes(totals.collected),icon:CircleDollarSign,color:colors.success},
                                {label:'Outstanding',value:formatKes(totals.owed),icon:Clock3,color:colors.warning},
                            ].map(({label,value,icon:Icon,color})=>
                                <View style={styles.metric} key={label}>
                                    <View style={styles.metricLabel}><Icon size={16} color={color} /><Text style={styles.label}>{label}</Text></View>
                                    <Text style={styles.amount}>{value}</Text>
                                </View>)}
                        </View>
                        <Text style={styles.caption}>{formatKes(PRICE_PER_TERM)} per school at the start of each term. Unpaid schools switch to read-only after {GRACE_DAYS} days.</Text>
                    </>}
                    {tab === 'resources' ? <ResourceLibrary owner /> : tab==='users' && selected ? <DirectoryPanel key={selected.schoolId} school={selected} close={()=>setSchoolId('')} /> : tab === 'details' ? <>
                        <SectionLabel>Where schools pay</SectionLabel>
                        <PaymentDetails initial={data.instructions} onSaved={query.refresh} onMessage={setMessage} />
                    </> : <>
                        <Text style={styles.heading}>{tab === 'users' ? 'School directory' : 'School invoices'}</Text>
                        <TextField label="Search schools" value={search} onChangeText={setSearch} />
                        <ScrollTabs tabs={ownerFilters} value={filter} onChange={setFilter} />
                        <Text style={styles.total}>{results.length} of {schools.length} {schools.length === 1 ? 'school' : 'schools'} · {tab === 'billing' ? totals.unpaid + ' unpaid overall' : ownerTotals(results).active + ' active accounts'}</Text>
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
    bar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.md },
    brand: { color: colors.primary, fontSize: 21, fontFamily: fonts.displayHeavy },
    owner: { color: colors.muted, fontSize: 13, fontFamily: fonts.semibold },
    title: { ...pageTitle, color: colors.foreground, marginBottom: spacing.md },
    nav: { flexDirection: 'row', flexWrap: 'wrap', padding: 5, gap: 4, marginBottom: spacing.lg, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16 },
    tab: { flexBasis: '47%', flexGrow: 1, minHeight: 46, borderRadius: 12, flexDirection: 'row', gap: 5, paddingHorizontal: 4, justifyContent: 'center', alignItems: 'center' },
    tabLabel: { color: colors.muted, fontFamily: fonts.semibold, fontSize: 13, flexShrink: 1, textAlign: 'center' },
    selected: { backgroundColor: colors.primarySolid },
    selectedText: { color: colors.white },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    metric: { flexGrow: 1, flexBasis: '46%', padding: spacing.md, borderRadius: 16, backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, gap: spacing.sm },
    metricLabel: { gap: spacing.sm },
    label: { fontSize: 12, fontFamily: fonts.medium, color: colors.muted, flexShrink: 1 },
    amount: { fontSize: 18, fontFamily: fonts.bold, color: colors.foreground },
    caption: { fontSize: 13, lineHeight: 20, fontFamily: fonts.regular, color: colors.muted, marginVertical: spacing.md },
    heading: { fontSize: 18, fontFamily: fonts.bold, color: colors.foreground, marginBottom: spacing.sm },
    name: { fontSize: 15, fontFamily: fonts.bold, color: colors.foreground },
    sub: { fontSize: 13, fontFamily: fonts.regular, color: colors.muted, marginTop: 4 },
    pay: { marginTop: spacing.sm, padding: spacing.sm, borderRadius: 12, backgroundColor: colors.mutedBg },
    total: { fontSize: 13, fontFamily: fonts.semibold, color: colors.foreground, marginBottom: spacing.sm },
}));
