import React, { useMemo } from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useApiQuery } from '@/lib/useApiQuery';
import { formatPercent, scoreColor } from '@/lib/format';
import { spacing, fonts, makeStyles, useTheme } from '@/lib/theme';
import {
    BackLink, Badge, Button, Card, EmptyState, ErrorBanner, ListCard, ListRow, LoadingView, ProgressBar, Screen, SectionLabel, StatGrid, StatTile,
} from '@/components/ui';
import { SubjectTypeBadge } from '@/components/student/SubjectTypeBadge';
import { AssignmentItem, sortHomework } from '@/components/student/AssignmentItem';
import { useFileViewer } from '@/components/FileViewer';
import { viewableAttachment } from '@/lib/viewableFile';
import type { DashboardData, PerformanceTrend, Subject } from '@/lib/types';

export default function SubjectDetailScreen() {
    const { colors } = useTheme();
    const styles = useStyles();
    const router = useRouter();
    const { subjectId } = useLocalSearchParams<{ subjectId: string }>();
    const subjects = useApiQuery<Subject[]>('/api/school/student/subjects');
    const perf = useApiQuery<PerformanceTrend[]>('/api/school/student/performance');
    const dash = useApiQuery<DashboardData>('/api/school/student/dashboard');
    const viewer = useFileViewer();

    const subject = (subjects.data ?? []).find((s) => s.id === subjectId) ?? null;
    const trend = useMemo(
        () =>
            subject
                ? (perf.data ?? []).flatMap((t) => {
                      const mark = t.subjects?.find((s) => s.name === subject.name);
                      return mark ? [{ label: `${t.termName} ${t.yearName}`.trim(), average: mark.average, overall: t.overallAverage }] : [];
                  })
                : [],
        [perf.data, subject],
    );

    if (subjects.loading || perf.loading || dash.loading) return <LoadingView />;

    // A failed load is not "Subject not found": say what failed and offer a retry.
    const failed = [subjects, perf, dash].find((q) => q.error && q.data == null);
    if (failed) {
        return (
            <Screen>
                <BackLink label="Subjects" />
                <ErrorBanner
                    message={failed.error ?? 'Could not load this subject.'}
                    onRetry={() => { subjects.reload(); perf.reload(); dash.reload(); }}
                />
            </Screen>
        );
    }

    if (!subject) {
        return (
            <Screen>
                <BackLink />
                <EmptyState title="Subject not found" description="This subject doesn't exist or you don't have access to it." />
            </Screen>
        );
    }

    const assignments = sortHomework((dash.data?.assignments ?? []).filter((a) => (a.subjectId ? a.subjectId === subject.id : a.subjectName === subject.name)));
    const materials = (dash.data?.materials ?? []).filter((m) => m.subjectName === subject.name);
    const latest = trend[trend.length - 1];
    const previous = trend[trend.length - 2];
    const change = latest && previous ? latest.average - previous.average : null;

    return (
        <Screen>
            <BackLink label="Subjects" />
            <Text style={styles.title}>{subject.name}</Text>
            <View style={styles.badgeRow}>
                <SubjectTypeBadge type={subject.subject_type} />
                {subject.code ? <Badge label={subject.code} /> : null}
                {subject.enrollment_role === 'ELECTIVE' ? <Badge label="My elective" variant="info" /> : null}
            </View>

            <Button variant="secondary" label="Study notes" onPress={() => router.push({ pathname: '/student/resources', params: { subject: subject.id } })} />
            <StatGrid>
                <StatTile label="Latest average" value={formatPercent(latest?.average, 1)} tone={scoreColor(colors, latest?.average)} />
                <StatTile
                    label="Change"
                    value={change == null ? '—' : `${change >= 0 ? '▲' : '▼'} ${Math.abs(change).toFixed(1)}`}
                    tone={change == null ? undefined : change >= 0 ? colors.success : colors.danger}
                    sub="vs previous term"
                />
                <StatTile label="vs my overall" value={latest ? `${(latest.average - latest.overall >= 0 ? '+' : '')}${(latest.average - latest.overall).toFixed(1)}` : '—'} />
            </StatGrid>

            <SectionLabel>Performance trend</SectionLabel>
            <Card>
                {trend.length === 0 ? (
                    <EmptyState title="No performance data yet" />
                ) : (
                    trend.map((t) => (
                        <View key={t.label} style={styles.trendRow}>
                            <Text style={styles.trendLabel} numberOfLines={1}>{t.label}</Text>
                            <View style={{ flex: 1 }}>
                                <ProgressBar value={t.average} color={scoreColor(colors, t.average)} />
                            </View>
                            <Text style={styles.trendValue}>{formatPercent(t.average, 1)}</Text>
                        </View>
                    ))
                )}
            </Card>

            <SectionLabel>Assignments</SectionLabel>
            <Card>
                {assignments.length === 0 ? (
                    <EmptyState title="No assignments for this subject" />
                ) : (
                    assignments.map((a, i) => <AssignmentItem key={a.id} assignment={a} divider={i > 0} showSubject={false} onChanged={dash.refresh} />)
                )}
            </Card>

            <SectionLabel>Materials</SectionLabel>
            <ListCard>
                {materials.length === 0 ? (
                    <EmptyState title="No materials for this subject" />
                ) : (
                    materials.map((m) => <ListRow key={m.id} title={m.title} subtitle={m.fileType} onPress={m.fileUrl ? () => viewer.view(viewableAttachment(m.fileUrl as string)) : undefined} />)
                )}
            </ListCard>
        </Screen>
    );
}

const useStyles = makeStyles((colors) => ({
    title: { fontSize: 22, fontFamily: fonts.display, color: colors.foreground, marginBottom: spacing.sm },
    badgeRow: { flexDirection: 'row', gap: spacing.xs, marginBottom: spacing.lg },
    trendRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 6 },
    trendLabel: { width: 110, fontSize: 12, fontFamily: fonts.semibold, color: colors.foreground },
    trendValue: { width: 52, textAlign: 'right', fontSize: 12, fontFamily: fonts.bold, color: colors.foreground },
}));
