import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { PLAN_FOOTNOTE } from '@/lib/pricing';

export default function CTASection() {
  return (
    <section id="get-started" className="scroll-mt-20 bg-linear-to-br from-blue-800 to-[#06234d] px-6 py-16 text-center text-white md:py-20">
      <h2 className="mx-auto max-w-3xl text-4xl font-bold tracking-tight text-white md:text-5xl">Ready to set up <span className="text-sky-300">your school?</span></h2>
      <p className="mt-4 text-blue-100">{PLAN_FOOTNOTE}</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link href="/signup" className="inline-flex items-center gap-3 rounded-xl bg-emerald-300 px-6 py-4 font-bold text-emerald-950 hover:bg-emerald-200">Register your school <ArrowRight size={19} /></Link>
        <Link href="/activate" className="rounded-xl border border-white/50 px-5 py-4 font-semibold hover:bg-blue-950">Join with an invite code</Link>
      </div>
    </section>
  );
}
