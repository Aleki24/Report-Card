import React from 'react';
import { Document, Page, View, Text, StyleSheet } from '@react-pdf/renderer';
import { amountInWords, balanceState, formatKsh, methodLabel } from '../fee-account';
import { FEE_FONT, FeeFooter, FeeLetterhead, docDateTime } from './fees/FeeDocParts';
import type { FeeReceiptData } from './FeeReceiptDocument';
const navy = '#102d47',
    green = '#006957',
    muted = '#476079',
    line = '#d6e1ec';
const s = StyleSheet.create({
    page: {
        paddingHorizontal: 25,
        paddingTop: 15,
        paddingBottom: 84,
        fontFamily: FEE_FONT,
        fontSize: 9,
        color: navy,
    },
    bar: { flexDirection: 'row', height: 4, marginBottom: 9 },
    row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
    label: { fontSize: 7, fontWeight: 700, letterSpacing: 0.85, textTransform: 'uppercase', color: muted },
    detail: { marginTop: 4, fontSize: 9, fontWeight: 600 },
    amount: { fontWeight: 800, fontSize: 24, letterSpacing: -0.5, color: green, marginVertical: 2 },
    section: { marginTop: 8, marginBottom: 2, borderBottom: '1 solid ' + navy, paddingBottom: 5 },
    entry: { paddingVertical: 2.6, borderBottom: '0.5 solid ' + line },
    balance: {
        backgroundColor: '#e2f5ed',
        borderLeft: '3 solid ' + green,
        marginTop: 8,
        paddingHorizontal: 10,
        paddingVertical: 7,
    },
    sign: { borderTop: '0.6 solid ' + muted, paddingTop: 4, fontSize: 7.5, color: muted, flex: 1 },
});
function due(n: number) {
    const state = balanceState(n);
    return state === 'clear' ? 'Cleared' : state === 'credit' ? formatKsh(Math.abs(n)) + ' credit' : formatKsh(n);
}
function Line({ name, value }: { name: string; value: string }) {
    return (
        <View style={[s.row, s.entry]} wrap={false}>
            <Text style={{ flex: 1 }}>{name}</Text>
            <Text style={{ fontWeight: 600 }}>{value}</Text>
        </View>
    );
}
export function LedgerReceipt({ data }: { data: FeeReceiptData }) {
    const { school, receipt: r } = data;
    const other = Math.round((r.accountBalance - r.termBalance) * 100) / 100;
    const account = balanceState(r.accountBalance);
    return (
        <Document title={'Receipt ' + r.receiptNumber} author={school.name}>
            <Page size="A5" style={s.page}>
                <View fixed>
                    <View style={s.bar}>
                        <View style={{ flex: 3, backgroundColor: navy }} />
                        <View style={{ flex: 1, backgroundColor: '#12ae8a' }} />
                    </View>
                    <FeeLetterhead
                        school={school}
                        title="Fee receipt"
                        meta={r.receiptNumber}
                        sub={docDateTime(r.paidAt) + ' EAT'}
                    />
                    <View style={[s.row, { marginVertical: 8 }]}>
                        <View style={{ flex: 1.4 }}>
                            <Text style={s.label}>Learner</Text>
                            <Text style={[s.detail, { fontSize: 12 }]}>{r.learner.name}</Text>
                            <Text style={{ marginTop: 3, color: muted }}>
                                {[r.learner.admissionNumber, r.learner.className].filter(Boolean).join('   /   ')}
                            </Text>
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={s.label}>Received from</Text>
                            <Text style={s.detail}>{r.payerName || 'Name not recorded'}</Text>
                            <Text style={{ marginTop: 3, color: muted }}>
                                {[r.termName, r.yearName].filter(Boolean).join(' ')}
                            </Text>
                        </View>
                    </View>
                </View>
                <View style={{ backgroundColor: '#f1f6fa', padding: 9, borderRadius: 6 }} wrap={false}>
                    <View style={s.row}>
                        <View style={{ flex: 1.6 }}>
                            <Text style={s.label}>Payment received</Text>
                            <Text style={[s.amount, { fontSize: r.amount >= 1000000 ? 18 : 23 }]}>
                                {formatKsh(r.amount)}
                            </Text>
                        </View>
                        <View style={{ flex: 1, textAlign: 'right' }}>
                            <Text style={{ fontWeight: 700 }}>{methodLabel(r.method)}</Text>
                            {r.reference && <Text style={{ marginTop: 3 }}>{r.reference}</Text>}
                            {r.phoneNumber && (
                                <Text style={{ marginTop: 3, color: muted, fontSize: 8 }}>{r.phoneNumber}</Text>
                            )}
                        </View>
                    </View>
                    <Text style={{ color: muted, fontSize: 8, marginTop: 4 }}>{amountInWords(r.amount)}</Text>
                </View>
                {r.allocation.length > 0 && (
                    <View>
                        <Text style={[s.label, s.section]} minPresenceAhead={20}>
                            Payment breakdown
                        </Text>
                        {r.allocation.map((a, i) => (
                            <Line key={i} name={a.description} value={formatKsh(a.amount)} />
                        ))}
                    </View>
                )}
                <View wrap={false}>
                    <Text style={[s.label, s.section]}>Account after payment</Text>
                    <Line name={r.termName + ' fees billed'} value={formatKsh(r.termBilled)} />
                    <Line name="Paid this term including this payment" value={formatKsh(r.termPaidToDate)} />
                    <Line name={r.termName + ' balance'} value={due(r.termBalance)} />
                    {other !== 0 && <Line name="Other terms" value={due(other)} />}
                    <View style={[s.row, s.balance]}>
                        <Text style={{ fontWeight: 700, fontSize: 10, color: green }}>
                            {account === 'credit'
                                ? 'Account credit'
                                : account === 'clear'
                                  ? 'Account settled'
                                  : 'Total still due'}
                        </Text>
                        <Text style={{ fontWeight: 800, fontSize: 14, color: green }}>
                            {formatKsh(Math.abs(r.accountBalance))}
                        </Text>
                    </View>
                </View>
                {r.notes && <Text style={{ marginTop: 7, fontSize: 8, color: muted }}>{r.notes}</Text>}
                <View style={[s.row, { marginTop: 19 }]} wrap={false}>
                    <Text style={s.sign}>
                        {r.recordedByName ? 'Recorded by ' + r.recordedByName : 'Accounts office'}
                    </Text>
                    <Text style={s.sign}>School stamp</Text>
                </View>
                {r.status !== 'COMPLETED' && (
                    <Text
                        fixed
                        style={{
                            position: 'absolute',
                            top: 210,
                            left: 80,
                            fontSize: 85,
                            color: '#aa2222',
                            opacity: 0.26,
                            transform: 'rotate(-25deg)',
                        }}
                    >
                        VOID
                    </Text>
                )}
                <FeeFooter
                    inset={25}
                    qrDataUri={data.qrDataUri}
                    lines={[
                        'Official school receipt. Valid without a signature.',
                        data.qrDataUri
                            ? 'Scan the code or visit the link to verify this payment.'
                            : 'Verify this payment at the link below.',
                        data.verifyUrl,
                        school.name + '   /   Skulbase',
                    ]}
                />
            </Page>
        </Document>
    );
}
