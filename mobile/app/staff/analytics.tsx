import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router as nav, useLocalSearchParams } from 'expo-router';
import { useApiQuery } from '@/lib/useApiQuery';
import { withQuery } from '@/lib/api';
import { useGradeStreams } from '@/lib/useSchoolData';
import { examTypeLabel } from '@/lib/academics';
import { toneColorFor, formatPercent, passRateTone, pluralize, scoreColor } from '@/lib/format';
import { rowCard, spacing, fonts, makeStyles, useTheme } from '@/lib/theme';
import {
    Button, Card, ChipSelect, FilterGrid, EmptyState, ErrorBanner, ListCard, ListRow, LoadingView, ProgressBar,
    Screen, ScreenHeader, SectionLabel, StatGrid, StatTile,
} from '@/components/ui';
import { RequireScreen } from '@/components/RequireScreen';
import { ClassPerformanceList } from '@/components/dashboard/AdminSections';
import type { AnalyticsOverview, ClassAnalytics } from '@/lib/types';

const ALL = 'all';

/**
 * Two levels, as on the web: the school compares classes (the one comparison
 * valid across curricula), and everything else — subjects, merit list, trend —
 * lives inside a class, where there is one grade and one set of scales.
 */
export default function AnalyticsScreen() {
    return (
        <RequireScreen screen="analytics">
            <AnalyticsContent />
        </RequireScreen>
    );
}

function AnalyticsContent() {
    const { streams } = useGradeStreams();
    // A class tile on the home screen opens its class here.
    const params = useLocalSearchParams<{ stream?: string }>();
    const [streamId, setStreamId] = useState<string>(params.stream || ALL);
    const selected = streams.find((s) => s.id === streamId);

    return (
        <Screen>
            <ScreenHeader
                title="Analytics"
                description={selected ? `${selected.full_name} — subjects, merit list and trend` : 'How each class is doing. Open a class for its subjects and merit list.'}
            />
            <ChipSelect label="Class" options={[{ value: ALL, label: 'All classes' }, ...streams.map((s) => ({ value: s.id, label: s.full_name }))]} value={streamId} onChange={setStreamId} />
            {streamId === ALL ? <SchoolOverview onSelect={setStreamId} /> : <ClassView key={streamId} streamId={streamId} />}
        </Screen>
    );
}

function SchoolOverview({ onSelect }: { onSelect: (id: string) => void }) {
    const { colors } = useTheme();
    const { data, loading, error, reload } = useApiQuery<AnalyticsOverview>('/api/school/analytics/overview', { raw: true });
    if (loading) return <LoadingView />;
    if (error) return <ErrorBanner message={error} onRetry={reload} />;
    const withMarks = (data?.classes ?? []).filter((c) => c.mark_count > 0);
    if (!data || withMarks.length === 0) {
        return <EmptyState title="No marks recorded yet" action={<Button label="Enter marks" onPress={() => nav.push('/staff/exams')} />} />;
    }
    const s = data.summary;
    return (
        <>
            <Card style={{ backgroundColor: '#113c91', marginBottom: spacing.md }}>
                <Text style={{ fontFamily: fonts.bold, color: '#bfdbfe' }}>Classes with marks</Text>
                <Text style={{ fontFamily: fonts.bold, fontSize: 30, color: '#fff', marginVertical: 8 }}>{s.classes_with_marks} of {s.classes_total}</Text>
                <ProgressBar value={s.classes_total ? 100 * s.classes_with_marks / s.classes_total : 0} color="#34d399" />
                <Text style={{ color: '#fff', marginTop: 12 }}>School pass mark {s.pass_mark}%</Text>
            </Card>
            <StatGrid>
                <StatTile label="Learners" value={s.learners.toLocaleString()} />
                <StatTile label="Marks" value={s.mark_count.toLocaleString()} sub={data.academic_year ?? undefined} />
                <StatTile label="Exams awaiting marks" value={s.exams_awaiting_marks} tone={s.exams_awaiting_marks > 0 ? colors.warning : undefined} />
            </StatGrid>
            <SectionLabel>Classes by pass rate · lowest first</SectionLabel>
            <Card>
                <ClassPerformanceList
                    classes={data.classes.map((c) => ({ id: c.id, name: c.name, levelCode: c.level_code, students: c.students, markCount: c.mark_count, mean: c.mean, passRate: c.pass_rate }))}
                    passMark={s.pass_mark}
                    onSelect={onSelect}
                    preview={12}
                />
            </Card>
        </>
    );
}

const MERIT_PREVIEW = 15;

function ClassView({ streamId }: { streamId: string }) {
    const { colors } = useTheme();
    const styles = useStyles();
    const [termId, setTermId] = useState<string | null>(null);
    const [examType, setExamType] = useState<string | null>(null);
    const [showAll, setShowAll] = useState(false);
    const { data, loading, error, reload } = useApiQuery<ClassAnalytics>(
        withQuery('/api/school/analytics/class', { stream_id: streamId, term_id: termId, exam_type: examType }),
        { raw: true },
    );

    // Best first by mean; equal means share a rank.
    const subjects = useMemo(() => {
        const sorted = [...(data?.subjects ?? [])].sort((a, b) => b.mean_percentage - a.mean_percentage || b.pass_rate - a.pass_rate);
        return sorted.map((s) => ({ ...s, rank: sorted.findIndex((o) => o.mean_percentage === s.mean_percentage) + 1 }));
    }, [data]);

    if (loading && !data) return <LoadingView />;
    if (error) return <ErrorBanner message={error} onRetry={reload} />;
    if (!data) return null;

    const examTypes = [...new Set(data.series.filter((s) => s.term_id === data.scope.term_id).map((s) => s.exam_type))];
    const sittings = data.series.filter(p => p.mark_count > 0 && p.term_id === data.scope.term_id);
    const selectExam = (type: string) => {
        setShowAll(false);
        setExamType(type || null);
    };
    const merit = showAll ? data.merit : data.merit.slice(0, MERIT_PREVIEW);

    return (
        <>
            <FilterGrid>
                {data.terms.length > 1 ? <ChipSelect label="Term" options={data.terms.map((t) => ({ value: t.id, label: t.name }))} value={data.scope.term_id} onChange={(id) => { setTermId(id); selectExam(''); }} /> : null}
                {examTypes.length > 0 ? (
                    <ChipSelect
                        label="Sitting"
                        options={[{ value: '', label: 'Whole term' }, ...examTypes.map((t) => ({ value: t, label: examTypeLabel(t) }))]}
                        value={examType ?? ''}
                        onChange={selectExam}
                    />
                ) : null}
            </FilterGrid>

            {data.summary.mark_count === 0 ? (
                <EmptyState title="No marks for this selection" description="Pick another term or sitting." />
            ) : (
                <>
                    <StatGrid>
                        <StatTile label="Mean" value={formatPercent(data.summary.mean_percentage, 1)} tone={scoreColor(colors, data.summary.mean_percentage)} />
                        <StatTile label="Pass rate" sub={`At or above ${data.summary.pass_mark}%`} value={`${data.summary.pass_rate}%`} tone={toneColorFor(colors, passRateTone(data.summary.pass_rate))} />
                        <StatTile label="Learners" value={data.summary.student_count} />
                        <StatTile label="Subjects" value={data.summary.subject_count} />
                    </StatGrid>

                    {sittings.length > 1 ? (
                        <>
                            <SectionLabel>Class average by exam</SectionLabel>
                            <Text style={{ color: colors.muted, marginBottom: spacing.sm }}>Tap an exam to view its results.</Text>
                            <Card>
                                {sittings.map((p) => (
                                    <Pressable
                                        key={`${p.term_id}-${p.exam_type}`}
                                        accessibilityRole="button"
                                        accessibilityLabel={`${p.label}, average ${p.mean_percentage}%, show results`}
                                        accessibilityState={{ selected: examType === p.exam_type }}
                                        onPress={() => selectExam(p.exam_type)}
                                        style={[styles.trendRow, examType === p.exam_type && { backgroundColor: colors.primarySoft }]}
                                    >
                                        <Text style={styles.trendLabel}>{p.label}</Text>
                                        <View style={{ flex: 1 }}>
                                            <ProgressBar value={p.mean_percentage} color={colors.primary} />
                                        </View>
                                        <Text style={styles.trendValue}>{formatPercent(p.mean_percentage, 1)}</Text>
                                    </Pressable>
                                ))}
                            </Card>
                        </>
                    ) : null}
                    <SectionLabel>Subjects, best first</SectionLabel>
                    <ListCard>
                        {subjects.map((s) => (
                            <ListRow
                                key={s.subject_id}
                                left={<Text style={styles.rank}>{s.rank}</Text>}
                                title={s.subject_name}
                                subtitle={`Pass ${s.pass_rate}% · high ${formatPercent(s.highest)} · low ${formatPercent(s.lowest)} · ${pluralize(s.student_count, 'learner')}`}
                                right={
                                    <View style={{ alignItems: 'flex-end' }}>
                                        <Text style={[styles.rate, { color: scoreColor(colors, s.mean_percentage) }]}>{formatPercent(s.mean_percentage, 1)}</Text>
                                        {s.grade_symbol ? <Text style={styles.meta}>{s.grade_symbol}</Text> : null}
                                    </View>
                                }
                            />
                        ))}
                    </ListCard>

                    <SectionLabel>Merit list</SectionLabel>
                    <ListCard>
                        {merit.map((m) => (
                            <ListRow
                                key={m.student_id}
                                left={<Text style={styles.rank}>{m.rank ?? '—'}</Text>}
                                title={m.student_name}
                                subtitle={`${m.admission_number ?? '—'} · ${pluralize(m.subjects_sat, 'subject')}${m.incomplete ? ' · incomplete, ranked separately' : ''}`}
                                right={<Text style={[styles.rate, { color: scoreColor(colors, m.mean_percentage) }]}>{formatPercent(m.mean_percentage, 1)}</Text>}
                            />
                        ))}
                    </ListCard>
                    {data.merit.length > MERIT_PREVIEW ? (
                        <View style={{ marginTop: spacing.sm }}>
                            <Button variant="ghost" label={showAll ? 'Show top 15' : `Show all ${data.merit.length}`} onPress={() => setShowAll((v) => !v)} />
                        </View>
                    ) : null}


                </>
            )}
        </>
    );
}

const useStyles = makeStyles((colors) => ({
    classRow: { padding: spacing.md, gap: 6, ...rowCard(colors) },
    classHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    className: { flex: 1, fontSize: 14, fontFamily: fonts.bold, color: colors.primary },
    rate: { fontSize: 14, fontFamily: fonts.display },
    meta: { fontFamily: fonts.regular, fontSize: 11, color: colors.muted },
    rank: { width: 28, textAlign: 'center', fontSize: 14, fontFamily: fonts.display, color: colors.muted },
    trendRow: { minHeight: 44, borderRadius: 10, paddingHorizontal: 6, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 6 },
    trendLabel: { width: '36%', fontSize: 12, fontFamily: fonts.semibold, color: colors.foreground },
    trendValue: { width: 52, textAlign: 'right', fontSize: 12, fontFamily: fonts.bold, color: colors.foreground },
}));
