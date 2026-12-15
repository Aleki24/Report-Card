import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { fonts } from '@/lib/theme';
import React from 'react';
import { HomeScreen } from './Hero';
import {
    CalendarCheck, CircleCheck, ClipboardList, FileText, Megaphone, UserPlus, Users,
} from 'lucide-react-native';
import { FEATURE_ICONS } from '@/lib/featureIcons';
import type { DashboardData } from '@shared/dashboard';
import { dashboardActions, totalAttendanceCount } from '@shared/dashboard';
import { useApiQuery } from '@/lib/useApiQuery';
import { useCurrentUser } from '@/lib/UserContext';
import { hueForHref } from '@/lib/hues';
import { Card, ErrorBanner } from '@/components/ui';
import { OperationsOverview } from '@/components/OperationsOverview';
import { PendingSchoolsNotice, PlatformBillingNotice } from '@/components/platform/PendingSchools';
import { GradeResults } from './GradeResults';
import { DashboardHero } from './Hero';
import { DashboardSkeleton } from './Skeleton';
import { InsightCard, KpiTile, QuickActionGrid, Reveal, SectionTitle, type QuickAction } from './kit';
import {
    AcademicSummary, AttendanceBreakdown, ClassPerformanceList, FinanceSnapshot, RecentActivity, SetupChecklist, TodoList, UpcomingRounds,
} from './AdminSections';

const QUICK_ACTIONS = ([
    { label: 'Enter marks', href: '/staff/exams', icon: ClipboardList },
    { label: 'Report cards', href: '/staff/reports', icon: FileText },
    { label: 'Attendance', href: '/staff/attendance', icon: CalendarCheck },
    { label: 'Add learner', href: '/staff/people', icon: UserPlus },
    { label: 'Add staff', href: '/staff/people?tab=teachers', icon: FEATURE_ICONS.teachers },
    { label: 'Announce', href: '/staff/announcements', icon: Megaphone },
    { label: 'Assignment', href: '/staff/assignments', icon: FEATURE_ICONS.assignments },
    { label: 'Record payment', href: '/staff/fees', icon: FEATURE_ICONS.fees },
] as const).map((a) => ({ ...a, hue: hueForHref(a.href) })) satisfies readonly QuickAction[];

/**
 * The school's command centre, the web's admin dashboard: where the school is
 * in its term, what needs doing, the figures once, every common task, then
 * how classes are doing and what's coming up.
 */
export function AdminHome({ name }: { name: string }) {
    const router = useRouter();
    const { profile, hasModule } = useCurrentUser();
    const { data, loading, error, refresh, refreshing } = useApiQuery<DashboardData>('/api/school/dashboard', { raw: true });

    if (loading && !data) return <DashboardSkeleton />;

    const marked = data?.attendanceToday ? totalAttendanceCount(data.attendanceToday) : 0;
    const presentRate = marked > 0 && data?.attendanceToday ? Math.round((data.attendanceToday.present / marked) * 100) : null;
    const billed = (data?.financeSummary.totalCollected ?? 0) + (data?.financeSummary.unpaidBalance ?? 0);
    const collectedRate = billed > 0 ? Math.round(((data?.financeSummary.totalCollected ?? 0) / billed) * 100) : null;
    const passMark = data?.academicSummary.passMark ?? 50;
    let i = 0;

    return (
        <HomeScreen onRefresh={refresh} refreshing={refreshing}>
            <PendingSchoolsNotice />
            <PlatformBillingNotice />
            {data ? <SetupChecklist data={data} schoolKey={profile?.school_id ?? 'school'} /> : null}
            <Reveal index={i++}>
                <DashboardHero
                    name={name}
                    term={data?.term ?? null}
                    canEditTerms
                    search
                />
            </Reveal>
            {error ? <ErrorBanner message={error} onRetry={refresh} /> : null}

            {data ? (
                <>
                    <Reveal index={i++}>
                        {hasModule('analytics') ? (
                            <Pressable accessibilityRole="link" onPress={() => router.push('/staff/analytics')}>
                                <LinearGradient colors={['#151c83', '#1554ed', '#082780']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 18, padding: 18, marginBottom: 14, overflow: 'hidden' }}>
                                    <View pointerEvents="none" style={{ position: 'absolute', right: -40, top: -110, width: 270, height: 195, borderRadius: 140, transform: [{ rotate: '26deg' }], backgroundColor: '#ffffff12' }} />
                                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4, marginBottom: 12 }}>
                                        <Text style={{ color: '#fff', fontFamily: fonts.display, fontSize: 18 }}>Academic performance</Text>
                                        <Text style={{ color: '#dbeafe', fontFamily: fonts.medium, fontSize: 12 }}>This year</Text>
                                    </View>
                                    <AcademicSummary summary={data.academicSummary} />
                                    <Text style={{ color: '#fff', marginTop: 10, fontFamily: fonts.bold, textAlign: 'right' }}>View analytics →</Text>
                                </LinearGradient>
                            </Pressable>
                        ) : null}
                        <Card style={{ paddingBottom: 8 }}>
                            <SectionTitle title="Needs your attention" />
                            <TodoList data={{ ...data, takesRegisters: hasModule('attendance') && data.takesRegisters, hasFeeData: hasModule('fees') && data.hasFeeData }} />
                        </Card>
                    </Reveal>

                    <Reveal index={i++}>
                        <SectionTitle title="Quick actions" />
                        <QuickActionGrid actions={dashboardActions(QUICK_ACTIONS, hasModule)} />
                    </Reveal>

                    <Reveal index={i++}>
                        <OperationsOverview>
                            <KpiTile title="Learners" value={data.totalStudents.toLocaleString()} icon={Users} hue="blue" href="/staff/people" />
                            <KpiTile title="Teachers" value={data.totalTeachers} icon={FEATURE_ICONS.teachers} hue="violet" href="/staff/people?tab=teachers" />
                            <KpiTile title="Classes" value={data.totalClasses} icon={FEATURE_ICONS.classes} hue="amber" href="/staff/classes" />
                            {hasModule('attendance') && data.hasAttendanceData && presentRate != null ? (
                                <KpiTile title="Present today" value={`${presentRate}%`} icon={CircleCheck} hue="teal" href="/staff/attendance" tone="good" />
                            ) : null}
                            {hasModule('fees') && data.hasFeeData && collectedRate != null ? (
                                <KpiTile title="Fees collected" value={`${collectedRate}%`} icon={FEATURE_ICONS.fees} hue="emerald" href="/staff/fees" tone={collectedRate >= 80 ? 'good' : 'warn'} />
                            ) : null}
                        </OperationsOverview>
                    </Reveal>



                    <Reveal index={i++}>
                        <GradeResults passMark={passMark} />
                    </Reveal>

                    <Reveal index={i++} style={{ marginTop: 20 }}>
                        {hasModule('analytics') ? (
                            <InsightCard
                                title="Class performance"
                                meta={`${(data.classPerformance ?? []).filter((c) => c.markCount > 0).length} with marks · lowest pass rate first`}
                                action={{ label: 'Analytics', href: '/staff/analytics' }}
                            >
                                <ClassPerformanceList classes={data.classPerformance ?? []} passMark={passMark} />
                            </InsightCard>
                        ) : null}
                        <InsightCard title="Coming up" meta="Next three weeks" action={{ label: 'Exams', href: '/staff/exams' }}>
                            <UpcomingRounds rounds={data.upcomingRounds ?? []} />
                        </InsightCard>
                        {hasModule('attendance') && data.hasAttendanceData && data.attendanceToday ? (
                            <InsightCard title="Attendance today" meta={`${marked.toLocaleString()} marked`} action={{ label: 'Register', href: '/staff/attendance' }}>
                                <AttendanceBreakdown counts={data.attendanceToday} />
                            </InsightCard>
                        ) : null}
                        {hasModule('fees') && data.hasFeeData ? (
                            <InsightCard title="Fee collection" meta="Current term" action={{ label: 'Fees', href: '/staff/fees' }}>
                                <FinanceSnapshot collected={data.financeSummary.totalCollected} unpaid={data.financeSummary.unpaidBalance} overdue={data.financeSummary.overdueCount} />
                            </InsightCard>
                        ) : null}
                        <InsightCard title="Recent activity">
                            <RecentActivity activities={data.recentActivities} />
                        </InsightCard>
                    </Reveal>
                </>
            ) : null}
        </HomeScreen>
    );
}
