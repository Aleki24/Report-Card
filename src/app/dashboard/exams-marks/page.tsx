"use client";

import React, { Suspense } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
import { isRoleIn } from '@/lib/roles';
import { PenTool, Trophy, Send } from 'lucide-react';
import { PageTabs } from '@/components/ui/PageTabs';
import PageHeader from '@/components/dashboard/PageHeader';
import { ContentSkeleton } from '@/components/dashboard/LoadingSkeleton';
import { MarksSetupTab } from '@/components/exams-marks/MarksSetupTab';
import { ExamResultsTab } from '@/components/exams-marks/ExamResultsTab';
import { PublishResultsView } from '@/components/exams-marks/PublishResultsView';
import { FEATURE_ICONS } from '@/components/ui/featureIcons';

type Tab = 'setup' | 'results' | 'publish';

const parseTab = (t: string | null): Tab | null =>
  t === 'results' || t === 'publish' || t === 'setup' ? t : null;

export default function ExamsMarksPage() {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <ExamsMarksPageInner />
    </Suspense>
  );
}

function ExamsMarksPageInner() {
  const { role } = useAuth();
  const subject = role === 'SUBJECT_TEACHER';
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // The tab lives in the URL rather than in state. Deep links between tabs are
  // same-route client navigations that never remount this page — the admin
  // dashboard's "results awaiting approval" banner opens the Publish tab, and
  // the Publish tab's "Review marks" link jumps to the Results tab for one
  // exam — so reading the URL every render is what keeps those in sync.
  const tab: Tab = parseTab(searchParams.get('tab')) ?? 'setup';

  const selectTab = (id: Tab) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', id);
    // Leave a deep link's exam selection behind when the tab is switched by hand.
    params.delete('stream');
    params.delete('exam');
    params.delete('term');
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const tabs = [
    { id: 'setup' as const, label: subject ? 'Enter marks' : 'Enter & Correct Marks', icon: PenTool, hue: 'blue' as const, roles: ['ADMIN', 'CLASS_TEACHER', 'SUBJECT_TEACHER'] as const },
    { id: 'results' as const, label: subject ? 'My results' : 'Results & Reports', icon: Trophy, hue: 'blue' as const, roles: ['ADMIN', 'CLASS_TEACHER', 'SUBJECT_TEACHER'] as const },
    { id: 'publish' as const, label: subject ? 'Release' : 'Release Results', icon: Send, hue: 'blue' as const, roles: ['ADMIN', 'CLASS_TEACHER', 'SUBJECT_TEACHER'] as const },
  ].filter(t => isRoleIn(role, t.roles));

  // Derive the active tab in render so a role that can't see the current tab
  // falls back to the first available one — no effect / setState needed.
  const activeTab: Tab = tabs.some(t => t.id === tab) ? tab : (tabs[0]?.id ?? 'setup');

  return (
    <div className="w-full max-w-7xl mx-auto pb-10">
      <PageHeader
        title="Exams & Marks"
        eyebrow="Academics"
        icon={FEATURE_ICONS.examsMarks}
        hue="blue"
        description={subject ? 'Enter, check and release marks for your assigned subjects.' : 'Enter or correct marks, review results, and release them to learners.'}
      />

      <PageTabs tabs={tabs} active={activeTab} onSelect={selectTab} label="Exams & Marks" idPrefix="exams" />
      <div role="tabpanel" id="exams-panel" aria-labelledby={`exams-tab-${activeTab}`}>

      {subject && <MarksSetupTab key={activeTab} view={activeTab} />}
      {!subject && activeTab === 'setup' && <MarksSetupTab />}
      {!subject && activeTab === 'results' && <ExamResultsTab />}
      {!subject && activeTab === 'publish' && <PublishResultsView />}
      </div>
    </div>
  );
}
