import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { ArrowRight, BookOpen, CheckCircle2, Heart, ShieldCheck } from 'lucide-react';
import { Section, SectionHeader } from './ui/Section';

type Role = {
  label: string;
  title: string;
  description: string;
  icon: LucideIcon;
  features: string[];
};

const ROLES: Role[] = [
  {
    label: 'Full control',
    title: 'Administrator',
    description:
      'Set up the school, manage accounts and review results across classes.',
    icon: ShieldCheck,
    features: [
      'School structure and grading scales',
      'Teacher and student management',
      'Report card generation & export',
      'School performance by class',
    ],
  },
  {
    label: 'Streamlined input',
    title: 'Teachers',
    description:
      'Work with your own classes, subjects and learners.',
    icon: BookOpen,
    features: ['Rapid exam marks input', 'Daily attendance marking', 'Class performance overview', 'Report card comments & generation'],
  },
  {
    label: 'Connected access',
    title: 'Students & Parents',
    description:
      "Follow each learner’s progress from home.",
    icon: Heart,
    features: [
      'Personal academic performance view',
      'Report card download access',
      'Subject-wise analytics & trends',
      'Parent portal for linked learners',
    ],
  },
];

export default function RolesSection() {
  return (
    <Section id="roles">
      <SectionHeader eyebrow="School community" title="The right tools for" highlight="each person." />
      <ul className="grid gap-5 lg:grid-cols-3">
        {ROLES.map(({ title, icon: Icon, description, features }) => (
          <li key={title} className="flex flex-col rounded-3xl border border-border bg-card p-6 shadow-sm sm:p-8">
            <Icon size={48} className="mb-5 rounded-2xl bg-primary/10 p-3 text-primary" />
            <h3 className="text-2xl font-bold">{title}</h3>
            <p className="mt-2 mb-6 text-muted-foreground">{description}</p>
            <ul className="mt-auto space-y-3 border-t border-border pt-5">
              {features.map(item => <li key={item} className="flex gap-2 text-sm"><CheckCircle2 className="size-5 shrink-0 text-emerald-600" />{item}</li>)}
            </ul>
          </li>
        ))}
      </ul>
      <Link href="/features" className="mx-auto mt-7 flex w-fit items-center gap-2 font-semibold text-primary hover:underline">See all features <ArrowRight size={17} /></Link>
    </Section>
  );
}
