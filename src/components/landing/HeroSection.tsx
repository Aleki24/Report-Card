import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, MapPin } from 'lucide-react';
import { FEATURE_ICONS as I } from '@/components/ui/featureIcons';

const highlights = [
  [I.cbc, 'CBC assessments', 'Record progress by learning area.', 'bg-blue-100 text-blue-700'],
  [I.reports, 'Report cards', 'Turn marks into printable reports.', 'bg-emerald-100 text-emerald-700'],
  [I.fees, 'School fees', 'Track payments and balances.', 'bg-amber-100 text-amber-700'],
  [I.announcements, 'Parent updates', 'Share school news by SMS.', 'bg-violet-100 text-violet-700'],
] as const;

export default function HeroSection() {
  return (
    <>
      <section className="relative isolate mt-[76px] bg-[#06234d] text-white">
        <Image src="/principal.webp" alt="" fill priority sizes="100vw" className="-z-20 object-cover object-[78%_25%] max-md:!h-[330px]" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(0deg,#06234d_calc(100%_-_320px),transparent_calc(100%_-_135px))] md:bg-[linear-gradient(90deg,#041b41_0%,#062656ef_29%,#062656af_50%,transparent_76%)]" />
        <div className="mx-auto max-w-7xl px-6 pt-60 pb-12 md:py-24 lg:px-12 lg:py-32">
          <p className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-[#06234d]/60 px-4 py-2 text-sm font-semibold"><MapPin size={16} className="text-emerald-300" />Built for Kenyan schools</p>
          <h1 className="mt-5 text-[clamp(2rem,7.8vw,4.75rem)] leading-[1.1] font-bold tracking-[-0.04em] md:text-[clamp(2.5rem,5.6vw,4.75rem)] text-white">Run your school<br /><span className="text-sky-300">with ease.</span></h1>
          <p className="mt-5 max-w-md text-lg leading-relaxed text-blue-50 md:max-w-[48%] lg:max-w-lg">Bring marks, report cards, fees and parent updates together. Manage your school from a laptop or phone.</p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link className="inline-flex items-center gap-3 rounded-xl bg-emerald-300 px-6 py-4 font-bold text-emerald-950 hover:bg-emerald-200" href="/signup">Register your school <ArrowRight size={19} /></Link>
            <a href="#how-it-works" className="rounded-xl border border-white/50 bg-blue-950/40 px-5 py-4 font-semibold hover:bg-blue-950">How it works</a>
          </div>
          <p className="mt-6 text-sm text-blue-100">Already invited? <Link href="/activate" className="font-semibold text-white underline underline-offset-4">Activate account</Link> or <Link href="/login" className="font-semibold text-white underline underline-offset-4">sign in</Link></p>
        </div>
      </section>
      <section className="bg-gradient-to-b from-card to-primary/5">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-6 py-16 lg:grid-cols-[4fr_5fr] lg:px-12 lg:py-24">
          <div>
            <p className="text-xs font-bold tracking-widest text-primary uppercase">On the web and mobile</p>
            <h2 className="mt-3 text-4xl font-bold tracking-tight md:text-5xl">One clear view <br />of your school.</h2>
            <ul className="mt-8 grid gap-5 sm:grid-cols-2">
              {highlights.map(([Icon, title, body, tone]) => (
                <li key={title}>
                  <Icon size={40} className={`mb-2 rounded-xl p-2 ${tone}`} />
                  <h3 className="font-semibold">{title}</h3>
                  <p className="text-sm text-muted-foreground">{body}</p>
                </li>
              ))}
            </ul>
            <Link href="#showcase" className="mt-7 inline-flex items-center gap-2 font-bold text-primary hover:underline">Explore the dashboard <ArrowRight size={18} /></Link>
          </div>
          <div className="relative mx-auto w-full max-w-2xl py-5 pr-[13%] pl-[4%]">
            <div className="relative rounded-t-2xl border-[6px] border-slate-900 bg-slate-900 shadow-2xl md:border-[10px]">
              <Image src="/demo-dashboard.jpg" width={1440} height={900} sizes="(min-width: 1024px) 520px, 80vw" alt="Skulbase school dashboard on the web" />
              <div className="absolute -bottom-4 -left-[6%] h-3 w-[112%] rounded-b-3xl bg-gradient-to-b from-slate-200 to-slate-500" />
            </div>
            <Image src="/demo-phone.jpg" width={390} height={844} sizes="(min-width: 1024px) 130px, 20vw" alt="Skulbase dashboard in a phone browser with floating navigation" className="absolute right-0 bottom-0 w-[21%] rounded-[16%/8%] border-4 border-slate-950 shadow-xl md:border-[6px]" />
          </div>
        </div>
      </section>
    </>
  );
}
