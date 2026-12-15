'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { Section, SectionHeader } from './ui/Section';
import { BrowserShot } from './ui/ProductShot';

const screens = [
  {
    name: 'Exam trends', image: '/demo-class.jpg', path: '/dashboard/analytics',
    alt: 'Demo Academy class averages across five exams with a 50% pass mark',
    title: 'See how a class is progressing',
    body: 'Choose a class and term, then select an exam to look more closely at the results.',
    points: ['Compare averages across exams', 'Check subjects against your grading scale', 'Review individual results in the merit list'],
  },
  {
    name: 'School overview', image: '/demo-overview.jpg', path: '/dashboard/analytics',
    alt: 'Demo school with marks recorded for ten out of twelve classes',
    title: 'Find classes that need support',
    body: 'See which classes have marks for the selected period and where teachers still need to enter results.',
    points: ['Check how many papers are awaiting marks', 'Compare class pass rates', 'Open a class for subject results'],
  },
  {
    name: 'Daily dashboard', image: '/demo-dashboard.jpg', path: '/dashboard',
    alt: 'School dashboard with pass rate, tasks and common actions',
    title: 'Start with the work that needs attention',
    body: 'Go straight from a reminder to entering marks, releasing results or reviewing overdue fees.',
    points: ['Find a learner by admission number', 'Review the school average and pass rate', 'See attendance when your school uses it'],
  },
];

export default function ShowcaseSection() {
  const [index, setIndex] = useState(0);
  const screen = screens[index];
  return (
    <Section id="showcase">
      <SectionHeader eyebrow="Inside Skulbase" title="From individual marks to" highlight="school performance." />
      <div role="group" aria-label="Choose a screenshot" className="mx-auto mb-8 flex w-fit max-w-full flex-wrap justify-center gap-1 rounded-2xl border border-border bg-card p-1.5 shadow-sm">
        {screens.map((item, i) => (
          <button type="button" key={item.name} aria-pressed={i === index} onClick={() => setIndex(i)}
            className="min-h-11 cursor-pointer rounded-xl px-4 text-sm font-semibold text-muted-foreground hover:bg-muted aria-pressed:bg-blue-700 aria-pressed:text-white">
            {item.name}
          </button>
        ))}
      </div>
      <div className="grid items-center gap-8 lg:grid-cols-[1.7fr_1fr] lg:gap-12" aria-live="polite">
        <a href={screen.image} target="_blank" rel="noopener noreferrer" className="block min-w-0 rounded-3xl bg-blue-100/70 p-3 md:p-6 dark:bg-blue-900/30" aria-label={`Open full-size ${screen.name} screenshot in a new tab`}>
          <BrowserShot key={screen.image} src={screen.image} alt={screen.alt} path={screen.path} sizes="(min-width: 1025px) 670px, 95vw" />
        </a>
        <div>
          <p className="mb-3 text-xs font-bold tracking-widest text-emerald-700 uppercase dark:text-emerald-300">Demo Academy · Sample data</p>
          <h3 className="text-3xl font-bold tracking-tight">{screen.title}</h3>
          <p className="my-4 leading-relaxed text-muted-foreground">{screen.body}</p>
          <ul className="space-y-3">
            {screen.points.map(point => <li key={point} className="flex gap-3 text-sm"><CheckCircle2 className="size-5 shrink-0 text-emerald-600" />{point}</li>)}
          </ul>
          <Link href="/features" className="mt-6 inline-flex items-center gap-2 font-bold text-primary hover:underline">Explore all features <ArrowRight size={17} /></Link>
        </div>
      </div>
    </Section>
  );
}
