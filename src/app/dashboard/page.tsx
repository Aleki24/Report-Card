"use client";

import SchoolBar from '@/components/dashboard/SchoolBar';
import { cn } from '@/lib/utils';
import { TONES } from '@/components/ui/tones';
import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
import {
  ArrowRight, CheckCircle2, Send, Award, UserPlus, AlertTriangle, DoorOpen, type LucideIcon,
} from 'lucide-react';
import { buildTodos, dashboardActions, totalAttendanceCount, type DashboardData, type TodoKey } from '@/lib/dashboard';



import { DashboardSkeleton as LoadingSkeleton } from '@/components/dashboard/LoadingSkeleton';
import KpiTile from '@/components/dashboard/KpiTile';
import EmptyState from '@/components/dashboard/EmptyState';
import GradeResultsCard from '@/components/dashboard/GradeResultsCard';
import InsightCard from '@/components/dashboard/InsightCard';
import SectionTitle from '@/components/dashboard/SectionTitle';
import Link from 'next/link';
import { SetupChecklist } from '@/components/dashboard/SetupChecklist';
import ClassPerformanceList from '@/components/dashboard/ClassPerformanceList';
import TeacherDashboard from '@/components/dashboard/teacher/TeacherDashboard';
import { DashboardHeader } from '@/components/dashboard/DashboardHeader';
import UpcomingRounds from '@/components/dashboard/UpcomingRounds';
import { OperationsOverview } from '@/components/dashboard/OperationsOverview';
import { AUTO_FIT_GRID } from '@/components/dashboard/grid';
import { FEATURE_ICONS as I } from '@/components/ui/featureIcons';
import { QuickActions, type QuickActionItem } from '@/components/dashboard/QuickActions';
import { homePathForRole } from '@/lib/roles';

// ── Admin Dashboard ──────────────────────────────────────────
/*
  The school's command centre, built around the term.

  It used to open on a gradient banner whose only two buttons were "Generate
  Report Cards" and "Send SMS Results", as if that were all the app did, under
  a line saying the school was "running smoothly this term" whatever the data
  said, with a term name taken from a generic calendar. Marks outstanding,
  overdue fees and announcements each appeared three times over; a top bar
  repeated the profile the sidebar already shows.

  Now: where the school is in its own term, what needs doing (each item with
  its own action, and a clear "all caught up"), the figures once, and every
  common task given the same weight.
*/
function AdminDashboard({ userName }: { userName: string }) {
  const { hasModule } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const res = await fetch('/api/school/dashboard', { cache: 'no-store' });
      if (!res.ok) throw new Error(`dashboard ${res.status}`);
      setData(await res.json());
    } catch (err) {
      console.error('Dashboard fetch error:', err);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (loading) return <LoadingSkeleton />;
  // Zeros and "all caught up" from a failed request read as an empty or
  // finished school; say it failed instead.
  if (failed || !data) {
    return (
      <div className="mx-auto w-full max-w-7xl px-2 pb-8 sm:px-3 lg:px-4">
        <div className="card">
          <EmptyState
            hue="amber"
            icon={<AlertTriangle className="size-6" />}
            title="Couldn’t load the dashboard"
            description="Your school’s figures didn’t load. Check your connection and try again."
            action={<button type="button" className="btn-primary" onClick={() => void load()}>Try again</button>}
          />
        </div>
      </div>
    );
  }

  const attendanceTotal = data?.attendanceToday ? totalAttendanceCount(data.attendanceToday) : 0;
  const presentRate = attendanceTotal > 0 && data?.attendanceToday ? Math.round((data.attendanceToday.present / attendanceTotal) * 100) : null;
  const billed = (data?.financeSummary?.totalCollected ?? 0) + (data?.financeSummary?.unpaidBalance ?? 0);
  const collectedRate = billed > 0 ? Math.round(((data?.financeSummary?.totalCollected ?? 0) / billed) * 100) : null;

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 pb-8">
      <SchoolBar period={data.term?.kind === "in-term" ? [data.term.name, data.term.year].filter(Boolean).join(" · ") : undefined} />
      <SetupChecklist
        hasLogo={data?.hasLogo ?? false}
        totalTeachers={data?.totalTeachers ?? 0}
        totalStudents={data?.totalStudents ?? 0}
        totalUsers={data?.totalUsers ?? 0}
        setup={data?.setup ?? null}
      />

      {/* Where the school is in its term */}
      <DashboardHeader name={userName} term={data?.term ?? null} canEditTerms>
        <div className="flex flex-wrap gap-3">
          {hasModule('exams') && <Link href="/dashboard/exams-marks" className="btn-primary"><span aria-hidden>＋</span> Enter marks</Link>}
          {hasModule('report_cards') && <Link href="/dashboard/reports" className="btn-secondary"><I.reports size={17} /> Report cards</Link>}
        </div>
      </DashboardHeader>

      <div className={cn('grid items-stretch gap-4', hasModule('analytics') && 'lg:grid-cols-[1.08fr_1fr]')}>
        {hasModule('analytics') && (
          <Link href="/dashboard/analytics" className="group relative isolate flex min-w-0 flex-col justify-between gap-5 overflow-hidden rounded-2xl bg-linear-to-br from-[#131c81] via-[#134bdf] to-[#082387] p-5 text-white no-underline shadow-sm sm:p-6">
            <svg viewBox="0 0 500 160" aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 w-full text-blue-400/20">
              <path fill="currentColor" d="M0 0H500V105C320 178 270 14 0 0Z" />
              <path fill="currentColor" d="M180 0H500V66C360 83 343 7 180 0Z" />
            </svg>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold tracking-tight text-white">Academic performance</h2>
              <span className="text-sm text-blue-50">This year</span>
            </div>
            <AcademicSummary summary={data.academicSummary} />
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>{data.academicSummary?.markCount?.toLocaleString() ?? '0'} marks · Pass mark {data.academicSummary?.passMark ?? 50}%</span>
              <span className="inline-flex items-center gap-1 font-bold group-hover:underline">View analytics <ArrowRight size={16}/></span>
            </div>
          </Link>
        )}
        <section aria-labelledby="todo-heading" className="min-w-0 rounded-2xl border border-border bg-card px-5 pt-5 pb-2 shadow-sm">
          <SectionTitle><span id="todo-heading">Needs your attention</span></SectionTitle>
          <TodoList data={{ ...data, takesRegisters: hasModule('attendance') && data.takesRegisters, hasFeeData: hasModule('fees') && data.hasFeeData }} />
        </section>
      </div>

      {/* The figures, once */}
      {/* A grid rather than the 3-wide carousel: every figure in view at once. */}
      <section aria-label="Key figures" className="grid grid-cols-[repeat(auto-fit,minmax(min(138px,100%),1fr))] gap-px overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <KpiTile title="Learners" value={(data?.totalStudents ?? 0).toLocaleString()} icon={<I.people size={17} />} href="/dashboard/people" tone="blue" />
          <KpiTile title="Teachers" value={data?.totalTeachers ?? 0} icon={<I.teachers size={17} />} href="/dashboard/people?tab=teachers" tone="purple" />
          <KpiTile title="Classes" value={data?.totalClasses ?? 0} icon={<I.classes size={17} />} href="/dashboard/classes" tone="blue" />
          {hasModule('attendance') && data?.hasAttendanceData && presentRate != null && (
            <KpiTile title="Present today" value={`${presentRate}%`} icon={<I.attendance size={17} />} href="/dashboard/attendance" tone="green" />
          )}
          {hasModule('fees') && data?.hasFeeData && collectedRate != null && (
            <KpiTile title="Fees collected" value={`${collectedRate}%`} icon={<I.fees size={17} />} href="/dashboard/fees" tone={collectedRate >= 80 ? 'green' : 'amber'} />
          )}
      </section>

      {/* Every common task, the same weight */}
      <section aria-labelledby="actions-heading">
        <SectionTitle><span id="actions-heading">Quick actions</span></SectionTitle>
        <QuickActions items={dashboardActions(QUICK_ACTIONS, hasModule)} />
      </section>

      <OperationsOverview />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {hasModule('analytics') && (
          <InsightCard className="min-w-0 lg:col-span-2" title="Class performance" meta={`${(data?.classPerformance ?? []).filter(c => c.markCount > 0).length} with marks`} action={{ label: 'Analytics', href: '/dashboard/analytics' }}>
            <ClassPerformanceList classes={data?.classPerformance ?? []} passMark={data?.academicSummary?.passMark ?? 50} />
          </InsightCard>
        )}
        <InsightCard className={cn('min-w-0', !hasModule('analytics') && 'lg:col-span-3')} title="Coming up" meta="Next three weeks" action={{ label: 'Exams', href: '/dashboard/exams-marks' }}>
          <UpcomingRounds rounds={data?.upcomingRounds ?? []} />
        </InsightCard>
        <InsightCard title="Class results" className="min-w-0 lg:col-span-2">
          <div className="[&>div]:border-0 [&>div]:bg-transparent [&>div]:p-0 [&>div]:shadow-none">
            <GradeResultsCard />
          </div>
        </InsightCard>
        <InsightCard title="Recent activity" className="min-w-0">
          <RecentActivity activities={data?.recentActivities ?? []} />
        </InsightCard>
      </div>
      {((hasModule('attendance') && data.hasAttendanceData) || (hasModule('fees') && data.hasFeeData)) && (
      <section aria-label="Snapshots" className={cn(AUTO_FIT_GRID.card, 'gap-5')}>
        {hasModule('attendance') && data?.hasAttendanceData && (
          <InsightCard title="Attendance today" meta={`${attendanceTotal} marked`}>
            <AttendanceBreakdown present={data.attendanceToday?.present ?? 0} absent={data.attendanceToday?.absent ?? 0} late={data.attendanceToday?.late ?? 0} excused={data.attendanceToday?.excused ?? 0} />
          </InsightCard>
        )}
        {hasModule('fees') && data?.hasFeeData && (
          <InsightCard title="Fee collection" meta="Current term">
            <FinanceSnapshot collected={data.financeSummary?.totalCollected ?? 0} unpaid={data.financeSummary?.unpaidBalance ?? 0} overdue={data.financeSummary?.overdueCount ?? 0} />
          </InsightCard>
        )}
      </section>
      )}

    </div>
  );
}


const TODO_ICONS: Record<TodoKey, LucideIcon> = { 'open-exam': DoorOpen, release: Send, marks: I.examsMarks, grading: Award, attendance: I.attendance, fees: I.fees };

function TodoList({ data }: { data: DashboardData | null }) {
  const todos = buildTodos(data);
  if (todos.length === 0) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.06] p-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" aria-hidden><CheckCircle2 className="size-5" /></span>
        <div>
          <p className="text-sm font-semibold text-foreground">All caught up</p>
          <p className="text-xs text-muted-foreground">Every exam sat has marks, results are released and nothing is overdue.</p>
        </div>
      </div>
    );
  }
  return (
    <ul className="divide-y divide-border">
      {todos.map(({ key, hue, title, detail, cta, href }) => {
        const Icon = TODO_ICONS[key];
        return (
        <li key={key} className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 py-3">
          <div className="flex min-w-[min(100%,190px)] flex-1 items-start gap-3">
            <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-xl', TONES[hue].tile)} aria-hidden><Icon className="size-5" /></span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">{title}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{detail}</p>
            </div>
          </div>
          <Link href={href} className="ml-auto inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-primary hover:underline">
            {cta}<ArrowRight className="size-4" aria-hidden />
          </Link>
        </li>
        );
      })}
    </ul>
  );
}

const QUICK_ACTIONS: readonly QuickActionItem[] = [
  { label: 'Enter marks', href: '/dashboard/exams-marks', icon: I.examsMarks },
  { label: 'Report cards', href: '/dashboard/reports', icon: I.reports },
  { label: 'Attendance', href: '/dashboard/attendance', icon: I.attendance },
  { label: 'Add learner', href: '/dashboard/people', icon: UserPlus },
  { label: 'Add staff', href: '/dashboard/people?tab=teachers', icon: I.teachers },
  { label: 'Announcement', href: '/dashboard/announcements', icon: I.announcements },
  { label: 'Assignment', href: '/dashboard/assignments', icon: I.assignments },
  { label: 'Record payment', href: '/dashboard/fees?view=list', icon: I.fees },
];

function RecentActivity({ activities }: { activities: DashboardData['recentActivities'] }) {
  if (activities.length === 0) return <p className="py-4 text-center text-sm text-muted-foreground">Nothing yet this year.</p>;
  return (
    <ul className="flex flex-col divide-y divide-border/50">
      {activities.slice(0, 5).map((act, i) => {
        const row = (
          <>
            <span className="min-w-0 flex-1 text-[13px] text-foreground/85">{act.message}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{new Date(act.timestamp).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
          </>
        );
        return (
          <li key={i} className="py-2">
            {act.href ? <Link href={act.href} className="flex items-start gap-3 no-underline hover:text-primary">{row}</Link> : <div className="flex items-start gap-3">{row}</div>}
          </li>
        );
      })}
    </ul>
  );
}

/* Segment order keeps good (present) and bad (absent) non-adjacent so the
   stacked bar stays readable under red–green color-vision deficiency. */
const ATTENDANCE_SEGMENTS = [
  { key: 'present', label: 'Present', color: 'var(--viz-good)' },
  { key: 'late', label: 'Late', color: 'var(--viz-warn)' },
  { key: 'excused', label: 'Excused', color: 'var(--viz-info)' },
  { key: 'absent', label: 'Absent', color: 'var(--viz-bad)' },
] as const;

function AttendanceBreakdown({ present, absent, late, excused }: { present: number; absent: number; late: number; excused: number }) {
  const counts = { present, late, excused, absent };
  const total = present + absent + late + excused;

  if (total === 0) {
    return <div className="py-6 text-center text-sm italic text-muted-foreground">No attendance marked yet today</div>;
  }

  const rate = Math.round((present / total) * 100);

  return (
    <div>
      <div>
        <div className="text-xl font-bold leading-none tracking-tight text-foreground sm:text-2xl">{rate}%</div>
        <div className="mt-1.5 text-[11px] text-muted-foreground sm:text-xs">Present rate</div>
      </div>
      <div className="mt-4 flex h-2.5 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label={`Attendance: ${present} present, ${late} late, ${excused} excused, ${absent} absent`}>
        {ATTENDANCE_SEGMENTS.filter(s => counts[s.key] > 0).map(s => (
          <div
            key={s.key}
            title={`${s.label}: ${counts[s.key]}`}
            style={{ width: `${(counts[s.key] / total) * 100}%`, background: s.color }}
          />
        ))}
      </div>
      <div className="mt-2 text-xs text-muted-foreground">{present} of {total} marked present</div>
      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-border/50 pt-3 sm:flex sm:flex-wrap">
        {ATTENDANCE_SEGMENTS.map(s => (
          <div key={s.key} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.color }} />
            <span className="text-xs font-semibold text-foreground">{counts[s.key]}</span>
            <span className="text-xs text-muted-foreground">{s.label.toLowerCase()}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function FinanceSnapshot({ collected, unpaid, overdue }: { collected: number; unpaid: number; overdue: number }) {
  const billed = collected + unpaid;
  const rate = billed > 0 ? Math.round((collected / billed) * 100) : null;

  return (
    <div>
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="truncate text-xl font-bold leading-none tracking-tight text-foreground sm:text-2xl">{formatCurrency(collected)}</div>
          <div className="mt-1.5 text-[11px] text-muted-foreground sm:text-xs">Collected</div>
        </div>
        <div className="min-w-0 text-right">
          <div className="truncate text-base font-semibold leading-none tracking-tight text-foreground sm:text-lg">{formatCurrency(unpaid)}</div>
          <div className="mt-1.5 text-[11px] text-muted-foreground sm:text-xs">Outstanding</div>
        </div>
      </div>
      {rate !== null ? (
        <>
          <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-primary/15">
            <div className="h-full rounded-full bg-primary" style={{ width: `${rate}%` }} />
          </div>
          <div className="mt-2 text-xs text-muted-foreground">{rate}% of billed fees collected</div>
        </>
      ) : (
        <div className="mt-4 text-xs italic text-muted-foreground">No fees billed yet this term</div>
      )}
      <div className="mt-3 flex items-center gap-1.5 border-t border-border/50 pt-3">
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: overdue > 0 ? 'var(--viz-warn)' : 'var(--viz-good)' }} />
        {overdue > 0 ? (
          <Link href="/dashboard/fees" className="text-xs font-medium text-foreground no-underline hover:text-primary">
            {overdue} {overdue === 1 ? 'invoice' : 'invoices'} overdue — review
          </Link>
        ) : (
          <span className="text-xs text-muted-foreground">No overdue invoices</span>
        )}
      </div>
    </div>
  );
}

/**
 * Leads with pass rate rather than the mean mark.
 *
 * The mean blends every subject, exam type and paper difficulty into one
 * number, so it mostly reflects how hard the papers were: a perfectly healthy
 * school reads 46%. It used to be painted with the danger colour below 60,
 * which turned a normal term into a full-width red bar — and the label
 * disagreed with it, calling the same 46% "Fair". Pass rate answers a question
 * an admin can act on: how many learners are at or above the pass mark.
 */
function AcademicSummary({ summary }: { summary: DashboardData['academicSummary'] | null }) {
  if (!summary || summary.markCount === 0 || summary.passRate == null) {
    return <div className="py-6 text-center text-sm italic text-blue-100">Once marks are entered, your school average and pass rate will appear here.</div>;
  }

  const { passRate, recentAvg } = summary;
  const label = passRate >= 70 ? 'On track' : passRate >= 40 ? 'Room to improve' : 'Needs attention';
  return (
    <div>
      <dl className="flex flex-wrap gap-x-12 gap-y-3">
        {([['Pass rate', passRate], ['Average mark', recentAvg]] as const).map(([name, value]) => (
          <div key={name} className="flex flex-col-reverse gap-1">
            <dt className="font-medium text-blue-50">{name}</dt>
            <dd className="text-4xl font-bold tracking-tight tabular-nums sm:text-5xl">{value == null ? '—' : `${value}%`}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-5 h-3 overflow-hidden rounded-full bg-white/25" role="meter" aria-label="Pass rate" aria-valuemin={0} aria-valuemax={100} aria-valuenow={passRate}>
        <div className="h-full rounded-full bg-emerald-300" style={{ width: `${Math.min(100, Math.max(0, passRate))}%` }} />
      </div>
      <p className="mt-2 text-xs text-blue-50">{label} · Share of marks at or above the pass mark</p>
    </div>
  );
}

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-KE', { style: 'currency', currency: 'KES', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(amount);
}

export default function DashboardPage() {
  const { profile, role, loading } = useAuth();
  const router = useRouter();
  const userName = profile ? `${profile.first_name}` : '';

  useEffect(() => {
    // /student/dashboard is the canonical student home. Students can end up on this
    // shared /dashboard route via the "Dashboard" nav link (which every role has) or
    // a stale Clerk session-claim role that middleware's edge redirect misses — this
    // client-side check reads the real role from AuthProvider (backed by Supabase, not
    // the JWT), so it catches those cases and avoids ever rendering a student-facing
    // dashboard here.
    if (!loading && (role === 'STUDENT' || role === 'PARENT')) {
      router.replace(homePathForRole(role));
      return;
    }
    // A user who signed up but never finished redeeming an invite code stays in role
    // 'PENDING'. Nothing else routes them back to onboarding (e.g. "Sign in with
    // Google" from the login page always completes to /dashboard), and 'PENDING'
    // doesn't match isAdmin or any other branch below, so without this they'd land
    // on a permanently blank page with no error and no way forward.
    if (!loading && role === 'PENDING') {
      router.replace('/dashboard/onboarding');
    }
  }, [loading, role, router]);

  if (loading || role === 'STUDENT' || role === 'PENDING') return <div style={{ padding: 'var(--space-6)' }}><LoadingSkeleton /></div>;

  // STAFF (non-teaching staff: bursar, secretary, etc.) is not an admin — it
  // only ever sees the light staff landing below, never the admin dashboard.
  const isAdmin = role === 'ADMIN';

  return (
    <div className="min-w-0 flex-1">
      {isAdmin && <AdminDashboard userName={userName} />}
      {role === 'CLASS_TEACHER' && <TeacherDashboard variant="class" />}
      {role === 'SUBJECT_TEACHER' && <TeacherDashboard variant="subject" />}
      {role === 'STAFF' && (
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-1 pt-2 sm:px-2">
          <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-sky-600 to-indigo-600 px-5 py-7 text-white shadow-sm sm:px-8">
            <div className="pointer-events-none absolute -right-10 -top-14 h-44 w-44 rounded-full bg-white/10" aria-hidden />
            <p className="relative text-xs font-medium text-white/75 sm:text-sm">{profile?.job_title || 'Staff'}</p>
            <h1 className="relative mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">Welcome{userName ? `, ${userName}` : ''}</h1>
            <p className="relative mt-1.5 max-w-lg text-sm text-white/85">Keep up with school news here. Your duties (bursar, nurse, matron, driver…) add their pages to your menu.</p>
          </section>
          <OperationsOverview />
          <Link href="/dashboard/announcements" className="group flex items-center gap-4 rounded-2xl border border-border/60 bg-card p-5 no-underline shadow-sm transition-all hover:-translate-y-px hover:border-primary/40 hover:shadow-md">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><I.announcements size={20} aria-hidden /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-foreground group-hover:text-primary">Announcements</span>
              <span className="block text-xs text-muted-foreground">Read the latest notices from the school</span>
            </span>
            <ArrowRight size={16} className="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
          </Link>
        </div>
      )}
    </div>
  );
}
