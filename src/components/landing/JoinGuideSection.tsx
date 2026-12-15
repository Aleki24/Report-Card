import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { ArrowRight, BookOpen, GraduationCap, School } from 'lucide-react';
import { Section, SectionHeader } from './ui/Section';

type JoinPath = {
  icon: LucideIcon;
  audience: string;
  title: string;
  steps: string[];
  ctaLabel: string;
  ctaHref: '/signup' | '/activate';
};

const PATHS: JoinPath[] = [
  {
    icon: School,
    audience: 'School administrators',
    title: 'Register your school',
    steps: [
      'Create an account with your email or Google',
      'Complete the guided setup — school details, calendar, classes and subjects',
      'Invite your teachers and students with one-time invite codes',
    ],
    ctaLabel: 'Create school account',
    ctaHref: '/signup',
  },
  {
    icon: BookOpen,
    audience: 'Teachers',
    title: 'Join with an invite code',
    steps: [
      'Ask your school administrator for your 6-character invite code',
      'Activate your account once — with Google or a username & password',
      'Sign in to manage your classes, marks and report cards',
    ],
    ctaLabel: 'Activate your account',
    ctaHref: '/activate',
  },
  {
    icon: GraduationCap,
    audience: 'Students',
    title: 'Activate your portal',
    steps: [
      'Get your personal invite code from your school',
      'Activate your account once — no second code needed later',
      'View your marks, report cards and progress anytime',
    ],
    ctaLabel: 'Activate your account',
    ctaHref: '/activate',
  },
];

export default function JoinGuideSection() {
  return (
    <Section id="how-to-join" className="grid items-start gap-6 lg:grid-cols-[2fr_3fr] lg:gap-14">
      <SectionHeader align="left" eyebrow="Account access" title="How to join" highlight="Skulbase." description="Register a school if you manage it. If your school already uses Skulbase, start with your invitation." />
      <div className="space-y-3">
        {PATHS.map(({ icon: Icon, audience, title, steps, ctaLabel, ctaHref }) => (
          <details key={audience} name="joining" className="group rounded-2xl border border-border bg-card p-5 open:border-primary/40 open:shadow-sm">
            <summary className="flex cursor-pointer list-none items-center gap-4 [&::-webkit-details-marker]:hidden">
              <Icon className="size-11 shrink-0 rounded-xl bg-primary/10 p-2.5 text-primary" />
              <span><strong className="block text-lg">{audience}</strong><span className="text-sm text-muted-foreground">{title}</span></span>
              <ArrowRight className="ml-auto size-5 shrink-0 text-primary transition-transform group-open:rotate-90" />
            </summary>
            <ol className="my-5 space-y-3">
              {steps.map((step,i) => <li key={step} className="flex gap-3 text-sm"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 font-bold text-primary">{i+1}</span>{step}</li>)}
            </ol>
            <Link className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-700 px-5 text-sm font-bold text-white hover:bg-blue-800" href={ctaHref}>{ctaLabel}<ArrowRight size={16}/></Link>
          </details>
        ))}
      </div>
    </Section>
  );
}
