import React from 'react';
import { Image, Text, View, StyleSheet } from '@react-pdf/renderer';
import { FONTS } from '../pdfTheme';
import { buildReportModel, signed, type SubjectRow, type ReportModel } from '../reportModel';
import { BrandFooter, Crest, reportFooterMeta, SignatureSpace } from '../primitives';
import type { LayoutProps } from '../templates';

const navy = '#102e49',
    teal = '#006b63',
    grey = '#52687c',
    rule = '#d4e1e9',
    pale = '#f1f6f9',
    blue = '#2450c6';
const s = StyleSheet.create({
    page: { fontFamily: FONTS.inter, color: navy, fontSize: 9, flexGrow: 1 },
    head: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingTop: 20,
        paddingBottom: 14,
        borderBottom: '1.25 solid ' + navy,
    },
    title: { fontSize: 18, letterSpacing: -0.45, fontWeight: 800 },
    small: { fontSize: 7.7, color: grey, lineHeight: 1.35 },
    label: { fontSize: 7, fontWeight: 700, letterSpacing: 0.85, color: teal, textTransform: 'uppercase' },
    row: { flexDirection: 'row', alignItems: 'center' },
    section: { fontSize: 11, fontWeight: 700, letterSpacing: -0.15 },
    bar: { height: 4, backgroundColor: '#dae6ef', borderRadius: 2, marginTop: 4 },
    cell: { fontSize: 8.2, textAlign: 'center' },
    copy: { fontSize: 8.5, lineHeight: 1.4 },
});
function ResultRow({
    item: r,
    model: m,
    scores,
}: {
    item: SubjectRow;
    model: ReportModel;
    scores: LayoutProps['data']['subjectMarks'][number]['paperScores'];
}) {
    const papers = scores
        ?.map(({ code, score, maxScore }) => code + ' ' + (score == null ? '—' : score + '/' + maxScore))
        .join('   ');
    return (
        <View
            wrap={false}
            style={[s.row, { borderBottom: '0.5 solid ' + rule, paddingVertical: m.compact ? 4 : 5 * m.rowScale }]}
        >
            <View style={{ width: 139, paddingRight: 8 }}>
                <Text style={{ fontSize: 9, fontWeight: 700 }}>{r.name}</Text>
                {r.teacher && <Text style={s.small}>{r.teacher}</Text>}
                {papers && <Text style={s.small}>{papers}</Text>}
            </View>
            <View style={{ width: 65, paddingRight: 10 }}>
                <Text style={{ fontSize: 10, fontWeight: 700 }}>{r.mark == null ? '—' : r.mark + '%'}</Text>
                {r.mark != null && (
                    <View style={s.bar}>
                        <View
                            style={{
                                height: 4,
                                backgroundColor: teal,
                                borderRadius: 2,
                                width: Math.max(0, Math.min(100, r.mark)) + '%',
                            }}
                        />
                    </View>
                )}
            </View>
            <Text style={[s.cell, { width: 41, fontWeight: 700, color: blue }]}>
                {r.mark == null ? '—' : r.grade}
            </Text>
            {m.isKCSE && (
                <Text style={[s.cell, { width: 33 }]}>
                    {r.mark == null ? '—' : (r.points ?? '—')}
                    {!r.countsForPoints ? '*' : ''}
                </Text>
            )}
            {m.hasClassAverage && (
                <Text style={[s.cell, { width: 42 }]}>{r.classAverage == null ? '—' : r.classAverage + '%'}</Text>
            )}
            {m.hasPrevious && (
                <Text style={[s.cell, { width: 44, color: (r.change ?? 0) > 0 ? teal : navy, fontWeight: 600 }]}>
                    {r.change == null ? '—' : signed(r.change)}
                </Text>
            )}
            {m.showPositions && (
                <Text style={[s.cell, { width: 42 }]}>{r.mark == null ? '—' : (r.rank ?? '—')}</Text>
            )}
            <Text style={{ flex: 1, paddingLeft: 6, fontSize: m.compact ? 7.5 : 8, lineHeight: 1.27 }}>
                {r.remark}
            </Text>
        </View>
    );
}
function Score({ title, value, detail }: { title: string; value: string; detail?: string }) {
    return (
        <View style={{ flex: 1, paddingHorizontal: 10, borderLeft: '1 solid ' + rule }}>
            <Text style={s.label}>{title}</Text>
            <Text style={{ fontSize: 16, fontWeight: 800, marginVertical: 3 }}>{value}</Text>
            {detail && <Text style={s.small}>{detail}</Text>}
        </View>
    );
}
export function HorizonLayout({ data, qrCodeDataUri }: LayoutProps) {
    const m = buildReportModel(data, qrCodeDataUri);
    const hasMarks = m.subjects.some((r) => r.mark != null);
    const columns: [string, number][] = [[m.gradeNoun, 41]];
    if (m.isKCSE) columns.push(['Pts', 33]);
    if (m.hasClassAverage) columns.push(['Class', 42]);
    if (m.hasPrevious) columns.push(['Change', 44]);
    if (m.showPositions) columns.push(['Rank', 42]);
    const note = [
        m.hasClassAverage ? 'Class = class average.' : '',
        m.hasPrevious ? 'Change in percentage points since ' + m.previousLabel + '.' : '',
        m.isKCSE && m.subjects.some((r) => !r.countsForPoints) ? '* Excluded from points.' : '',
    ]
        .filter(Boolean)
        .join('  ');
    const signs = [
        {
            title: 'Class teacher',
            ...m.classTeacher,
            comment: hasMarks ? m.teacherComment : data.classTeacherComment?.trim(),
        },
        { ...m.principal, comment: hasMarks ? m.principalComment : data.principalComment?.trim() },
    ];
    return (
        <View style={s.page}>
            <View fixed style={{ paddingHorizontal: 29 }}>
                <View style={s.head}>
                    <Crest
                        size={45}
                        initial={m.school.initial}
                        logo={m.school.logo}
                        background={navy}
                        color="#ffffff"
                        fontFamily={FONTS.inter}
                        radius={12}
                    />
                    <View style={{ flex: 1 }}>
                        <Text style={s.title}>{m.school.name}</Text>
                        {m.school.motto && (
                            <Text style={{ fontSize: 8.4, color: teal, marginVertical: 2 }}>{m.school.motto}</Text>
                        )}
                        {m.school.address && <Text style={s.small}>{m.school.address}</Text>}
                    </View>
                    <View style={{ width: 128, textAlign: 'right' }}>
                        <Text style={s.label}>Academic report</Text>
                        <Text style={{ fontSize: 10, fontWeight: 700, marginVertical: 3 }}>{m.exam.title}</Text>
                        <Text style={s.small}>{m.exam.year}</Text>
                    </View>
                    {/* eslint-disable-next-line jsx-a11y/alt-text -- React PDF image */}
                    {m.qrCode && <Image src={m.qrCode} style={{ width: 46, height: 46 }} />}
                </View>
                <View style={[s.row, { justifyContent: 'space-between', paddingVertical: 12, gap: 14 }]}>
                    <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 15, fontWeight: 700 }}>{m.learner.name}</Text>
                        {m.learner.pathway && <Text style={s.small}>{m.learner.pathway}</Text>}
                    </View>
                    <View style={{ textAlign: 'right', maxWidth: 210 }}>
                        <Text style={{ fontWeight: 700 }}>{m.learner.className}</Text>
                        <Text style={s.small}>Admission {m.learner.admission}</Text>
                    </View>
                </View>
            </View>
            <View style={{ paddingHorizontal: 29 }}>
                <View
                    wrap={false}
                    style={{
                        flexDirection: 'row',
                        paddingVertical: 12,
                        backgroundColor: pale,
                        borderLeft: '3 solid ' + teal,
                    }}
                >
                    <Score
                        title="Mean"
                        value={hasMarks ? m.mean + '%' : '—'}
                        detail={
                            m.meanChange != null
                                ? signed(m.meanChange) + ' points vs ' + m.previousLabel
                                : undefined
                        }
                    />
                    <Score
                        title={m.gradeNoun}
                        value={hasMarks ? m.grade : '—'}
                        detail={hasMarks ? m.gradeCaption : undefined}
                    />
                    <Score
                        title="Marks"
                        value={hasMarks ? m.totalMarks + ' / ' + m.totalMarksOutOf : '—'}
                        detail={
                            hasMarks && m.points != null
                                ? m.points + ' total points'
                                : m.classMean != null
                                  ? 'Class mean ' + m.classMean + '%'
                                  : undefined
                        }
                    />
                    {hasMarks && m.position && (
                        <Score
                            title="Class position"
                            value={m.position.rank + ' / ' + m.position.of}
                            detail={'By ' + m.rankedByLabel}
                        />
                    )}
                    {hasMarks && m.overallPosition && (
                        <Score
                            title="Overall"
                            value={m.overallPosition.rank + ' / ' + m.overallPosition.of}
                            detail={m.overallPosition.label}
                        />
                    )}
                </View>
                <View minPresenceAhead={30}>
                    <View style={[s.row, { justifyContent: 'space-between', marginTop: 16, marginBottom: 8 }]}>
                        <Text style={s.section}>Performance by {m.subjectNoun.toLowerCase()}</Text>
                        <Text style={s.small}>
                            {m.ranked.length} of {m.subjects.length} marked
                        </Text>
                    </View>
                    <View
                        style={[
                            s.row,
                            {
                                paddingVertical: 6,
                                backgroundColor: navy,
                                color: '#fff',
                                fontSize: 7.5,
                                fontWeight: 600,
                            },
                        ]}
                    >
                        <Text style={{ width: 139, paddingLeft: 5 }}>{m.subjectNoun}</Text>
                        <Text style={{ width: 65 }}>Mark</Text>
                        {columns.map(([title, width]) => (
                            <Text key={title} style={{ width, textAlign: 'center' }}>
                                {title}
                            </Text>
                        ))}
                        <Text style={{ flex: 1, paddingLeft: 6 }}>Teacher feedback</Text>
                    </View>
                </View>
                {m.subjects.map((r, i) => (
                    <ResultRow key={i} item={r} model={m} scores={data.subjectMarks[i]?.paperScores} />
                ))}
                {note && <Text style={[s.small, { marginTop: 5 }]}>{note}</Text>}
                {m.scale.length > 0 && (
                    <View wrap={false} style={{ marginTop: 10, backgroundColor: pale, padding: 8 }}>
                        <Text style={[s.label, { marginBottom: 4 }]}>Grading scale</Text>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                            {m.scale.map((row, i) => (
                                <Text key={i} style={{ fontSize: 7.2 }}>
                                    <Text style={{ fontWeight: 700 }}>{row.symbol} </Text>
                                    {row.range}
                                    {!m.isKCSE && row.label ? '  ' + row.label : ''}
                                </Text>
                            ))}
                        </View>
                    </View>
                )}
                <View wrap={false} style={{ flexDirection: 'row', gap: 22, marginTop: 16 }}>
                    {signs.map((v, i) => (
                        <View key={i} style={{ flex: 1 }}>
                            <Text style={[s.label, { marginBottom: 5 }]}>{v.title}</Text>
                            <Text style={[s.copy, { flexGrow: 1 }]}>{v.comment}</Text>
                            <SignatureSpace src={v.signature} height={m.compact ? 26 : 36} />
                            <Text style={[s.small, { paddingTop: 4, borderTop: '0.6 solid ' + grey }]}>
                                {v.name || 'Signature'}
                            </Text>
                        </View>
                    ))}
                </View>
                <View
                    wrap={false}
                    style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 20, marginTop: 17 }}
                >
                    {m.termDates.map((t) => (
                        <View key={t.label} style={{ flex: 1 }}>
                            <Text style={s.label}>{t.label}</Text>
                            <Text style={{ fontWeight: 600, marginTop: 3 }}>{t.value}</Text>
                        </View>
                    ))}
                    <View style={{ width: 180 }}>
                        <Text style={[s.small, { borderTop: '0.6 solid ' + grey, paddingTop: 4 }]}>
                            Parent or guardian signature
                        </Text>
                    </View>
                </View>
            </View>
            <BrandFooter
                ruleColor={teal}
                meta={reportFooterMeta(!!m.qrCode, m.exam.issued)}
                paddingX={29}
                paddingBottom={14}
            />
        </View>
    );
}
