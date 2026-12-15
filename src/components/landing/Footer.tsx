import Link from 'next/link';
import Image from 'next/image';
import { Wordmark } from '@/components/Wordmark';

type FooterLink = { label: string; href: string };
type FooterGroup = { heading: string; links: FooterLink[] };

const GROUPS: FooterGroup[] = [
  {
    heading: 'Product',
    links: [
      { label: 'Features', href: '/features' },
      { label: 'Report cards', href: '/features/report-cards' },
      { label: 'Exams & marks', href: '/features/exams' },
      { label: 'Pricing', href: '/pricing' },
    ],
  },
  {
    heading: 'Get started',
    links: [
      { label: 'Register your school', href: '/signup' },
      { label: 'Activate an invite code', href: '/activate' },
      { label: 'Sign in', href: '/login' },
    ],
  },
  {
    heading: 'Company',
    links: [
      { label: 'User guides', href: '/help' },
      { label: 'Contact', href: '/contact' },
      { label: 'Dashboard', href: '/dashboard' },
    ],
  },
];

const LEGAL_LINKS: FooterLink[] = [
  { label: 'Privacy policy', href: '/privacy' },
  { label: 'Delete account', href: '/delete-account' },
];

export default function Footer() {
  return (
    <footer className="relative z-10 border-t border-white/15 bg-[#06234d] px-6 text-white py-12 sm:px-6 md:py-16 lg:px-12">
      <div className="mx-auto grid max-w-[1184px] gap-8 sm:grid-cols-2 md:grid-cols-[1.5fr_repeat(3,1fr)]">
        <div className="flex flex-col gap-4">
          <Link href="/" className="flex w-fit items-center gap-2 rounded-xl bg-white px-3 py-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            <Image src="/images/logo.png" alt="" width={36} height={36} className="rounded-lg object-cover" />
            <Wordmark className="font-heading text-lg font-semibold tracking-tight" />
          </Link>
          <p className="max-w-xs text-sm leading-relaxed text-blue-100">
            The school management system built for Kenyan schools — marks, report cards, attendance and parents in one place.
          </p>
        </div>

        {GROUPS.map((group) => (
          <nav key={group.heading} aria-label={group.heading} className="flex flex-col gap-3">
            <h2 className="text-xs font-semibold tracking-widest text-white uppercase">{group.heading}</h2>
            <ul className="flex flex-col gap-1">
              {group.links.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="inline-flex min-h-9 items-center text-sm text-blue-100 transition-colors duration-200 hover:text-emerald-300 focus-visible:text-white focus-visible:underline focus-visible:outline-none"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>

      <div className="mx-auto mt-10 flex max-w-[1184px] flex-col items-center justify-between gap-3 border-t border-white/15 pt-6 text-xs text-blue-100 sm:flex-row">
        <span>
          © {new Date().getFullYear()} Skulbase School Management System. All rights reserved.
        </span>
        <nav aria-label="Legal" className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
          {LEGAL_LINKS.map((link) => (
            <Link key={link.href} href={link.href} className="inline-flex min-h-9 items-center transition-colors duration-200 hover:text-emerald-300 focus-visible:text-white focus-visible:underline focus-visible:outline-none">
              {link.label}
            </Link>
          ))}
          <span>Built for Kenyan schools 🇰🇪</span>
        </nav>
      </div>
    </footer>
  );
}
