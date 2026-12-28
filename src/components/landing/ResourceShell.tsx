/* eslint-disable @next/next/no-html-link-for-pages -- Use native links across routers to avoid background prefetches on limited data. */
import Head from 'next/head';
import type { ReactNode } from 'react';
import { Wordmark } from '@/components/Wordmark';
import { MarketingShell } from './ui/MarketingShell';

const sections = [
  ['/learning-resources', 'Books'],
  ['/exams', 'Exams'],
  ['/teacher-tools', 'Teacher Tools'],
];

export function ResourceShell({ title, children }: { title: string; children?: ReactNode }) {
  const header = (
    <header className="border-b border-slate-200">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 px-4 py-3">
        <a href="/" className="py-2 text-2xl font-extrabold"><Wordmark /></a>
        <nav aria-label="Learning resources" className="flex flex-wrap gap-x-5 text-sm font-bold">
          {sections.map(([url, label]) => (
            <a key={url} href={url} aria-current={label === title ? 'page' : undefined}
              className="py-3 hover:underline aria-current:text-blue-700 aria-current:underline underline-offset-8">{label}</a>
          ))}
        </nav>
      </div>
    </header>
  );
  return (
    <MarketingShell header={header} footer={
      <footer className="mx-auto max-w-5xl px-4 py-8 text-sm text-slate-600">
        Independent, curriculum-aligned resources from Skulbase. These are not official or KICD-approved publications.
      </footer>
    }>
      <Head>
        <title>{(title === 'Books' ? 'Supplemental preview' : title) + ' · Skulbase Learning Resources'}</title>
        <meta name="description" content="Independent, curriculum-aligned learning resources from Skulbase. No school account required. These resources are not official or KICD-approved." />
      </Head>
      <div className="bg-slate-50">
        <div className="mx-auto max-w-5xl px-4 py-10 md:py-16">
          {children ?? <>
            <h1 className="text-4xl font-bold">{title}</h1>
            <p className="my-6">There are no public {title.toLowerCase()} here yet.</p>
            <a className="font-bold text-blue-700 underline" href="/learning-resources">View learning resources</a>
          </>}
        </div>
      </div>
    </MarketingShell>
  );
}
