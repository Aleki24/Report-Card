import { learnerBooks } from '@/lib/learner-release.mjs';
import { useState } from 'react';
import { BookOpen, LockKeyhole, Monitor, Radical } from 'lucide-react';
import { ResourceShell } from '@/components/landing/ResourceShell';

type Book = {
  id: string;
  title: string;
  pages: number;
  chapters: { anchor: string; title: string }[];
};

const base = '/learning-resources/1.0.0-rc.3';

export async function getStaticProps() {
  return { props: { books: learnerBooks() } };
}

function Download({ book }: { book: Book }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function save() {
    setBusy(true);
    setMessage('');
    try {
      const res = await fetch('/api/learning-resources/' + book.id + '/pdf', {
        credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(45000),
      });
      if (res.status === 401) return setMessage('Sign in to download. Online reading is free.');
      if (res.status === 403) return setMessage('Downloads require personal Premium or an eligible paid school plan.');
      if (res.status !== 200 || res.headers.get('content-type') !== 'application/pdf') throw Error();
      const link = document.createElement('a');
      const url = URL.createObjectURL(await res.blob());
      link.href = url;
      link.download = book.id + '.pdf';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      setMessage('Download unavailable. Try again or read online.');
    } finally {
      setBusy(false);
    }
  }
  return <div>
    <button type="button" disabled={busy} onClick={save}
      className="flex items-center gap-2 rounded-lg bg-slate-100 px-4 py-3 text-slate-700">
      <LockKeyhole size={18} aria-hidden /> {busy ? 'Checking access…' : 'Download PDF · Premium'}
    </button>
    <p role="status" className="max-w-sm text-sm font-normal">{message}</p>
  </div>;
}

export default function Library({ books }: { books: Book[] }) {
  if (!books.length) {
    return (
      <ResourceShell title="Books">
        <h1 className="text-4xl font-bold">Learning resources</h1>
        <p className="mt-4 text-lg">No textbooks have been published here yet.</p>
      </ResourceShell>
    );
  }
  return (
    <ResourceShell title="Books">
      <p className="mb-3 text-sm font-bold uppercase tracking-widest text-blue-700">Learning resources</p>
      <h1 className="text-4xl font-extrabold tracking-tight md:text-5xl">Grade 10 study books</h1>
      <p className="mt-4 max-w-xl text-lg text-slate-600">
        Free supplemental preview for learners and teachers. Read online for free without an account.
      </p>
      <p className="mt-4 max-w-2xl rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm leading-6 text-blue-950">
        These independent, curriculum-aligned books are not official or approved by KICD or KNEC.
        Subject teacher review is pending. Use the books alongside your teacher’s guidance.
      </p>
      <nav aria-label="Browse by grade and subject" className="my-8 flex flex-wrap items-center gap-2">
        <a href="#grade-10" className="rounded-full bg-slate-900 px-4 py-3 text-sm font-bold text-white">Grade 10</a>
        {books.map(book => <a key={book.id} href={'#' + book.id}
          className="rounded-full border border-slate-300 bg-white px-4 py-3 text-sm font-semibold hover:border-blue-600">{book.title}</a>)}
      </nav>
      <section id="grade-10" aria-label="Grade 10" className="grid items-start gap-6 md:grid-cols-2">
        {books.map(book => {
          const maths = book.id === 'g10-core-mathematics';
          const Icon = maths ? Radical : Monitor;
          const file = base + '/' + book.id;
          return (
            <article key={book.id} id={book.id} className="min-w-0 scroll-mt-4 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200 target:ring-blue-600">
              <div className={maths ? 'bg-blue-900' : 'bg-teal-900'}>
                <div className="relative isolate overflow-hidden p-6 text-white">
                  <Icon aria-hidden className="absolute -right-6 -bottom-8 -z-10 size-44 -rotate-12 opacity-15" />
                  <p className="text-sm font-bold tracking-wide">GRADE 10 · SUPPLEMENTAL PREVIEW</p>
                  <h2 className="my-2 text-2xl font-bold">{book.title}</h2>
                  <p>{book.chapters.length} chapters · {book.pages} pages</p>
                </div>
              </div>
              <div className="p-5">
                <div className="flex flex-wrap gap-3 text-sm font-bold">
                  <a href={file + '.html'} aria-label={'Read ' + book.title} className="flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-3 text-white hover:bg-blue-800">
                    <BookOpen size={18} aria-hidden /> Read online
                  </a>
                  <Download book={book} />
                </div>
                <details className="mt-5 border-t border-slate-200">
                  <summary className="cursor-pointer pt-4 pb-2 font-semibold">Table of contents</summary>
                  <ol className="list-decimal pl-6 marker:text-slate-500">
                    {book.chapters.map(ch => <li key={ch.anchor}>
                      <a href={file + '.html#' + ch.anchor} className="block py-3 text-blue-800 hover:underline">{ch.title}</a>
                    </li>)}
                  </ol>
                </details>
              </div>
            </article>
          );
        })}
      </section>
    </ResourceShell>
  );
}
