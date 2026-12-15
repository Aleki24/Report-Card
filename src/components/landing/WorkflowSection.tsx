import type { LucideIcon } from 'lucide-react';
import { FileText, Settings, Users } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { PRICE_PER_TERM, formatKes } from '@/lib/pricing';

type Step = {
  icon: LucideIcon;
  title: string;
  duration: string;
  description: string;
};

const STEPS: Step[] = [
  {
    icon: Settings,
    title: 'Set up your school',
    duration: 'Day one',
    description:
      'A guided setup captures your school profile, academic year, terms, classes, streams, subjects and grading scales — CBC, 8-4-4 or both.',
  },
  {
    icon: Users,
    title: 'Bring everyone in',
    duration: 'Same afternoon',
    description:
      'Import students from a spreadsheet, assign teachers to classes and subjects, and send every person a one-time invite code by SMS or email.',
  },
  {
    icon: FileText,
    title: 'Run the term',
    duration: 'Every day after',
    description:
      'Mark attendance, enter exam marks, then generate report cards and performance analytics for any class in one click.',
  },
];

export default function WorkflowSection() {
  return (
    <section id="how-it-works" className="mx-auto max-w-7xl scroll-mt-20 px-6 py-16 lg:px-12">
      <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-20">
        <Image src="/classroom.webp" alt="Teacher working with learners at a laptop" width={900} height={900} sizes="(min-width: 1024px) 530px, 90vw" className="max-h-[520px] rounded-3xl object-cover" />
        <div>
          <p className="text-sm font-bold tracking-widest text-primary uppercase">Getting started</p>
          <h2 className="mt-3 text-4xl font-bold leading-tight tracking-tight">Set up your school in three steps.</h2>
          <ol className="mt-8 space-y-6">
            {STEPS.map((step, index) => (
              <li key={step.title} className="flex gap-4">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary/10 font-bold text-primary">0{index + 1}</span>
                <div><h3 className="text-lg font-bold">{step.title}</h3><p className="mt-1 leading-relaxed text-muted-foreground">{step.description}</p></div>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <div className="mt-16 flex flex-wrap items-center justify-between gap-6 rounded-3xl bg-linear-to-r from-[#06234d] to-blue-700 p-8 text-white md:p-12">
        <div><h2 className="text-3xl font-bold text-white">One school. One price.</h2><p className="mt-2 text-blue-100">Every module included.</p></div>
        <p><strong className="text-3xl">{formatKes(PRICE_PER_TERM)}</strong> per term</p>
        <Link href="/pricing" className="rounded-xl bg-emerald-300 px-6 py-3 font-bold text-emerald-950 hover:bg-emerald-200">See pricing details</Link>
      </div>
    </section>
  );
}
