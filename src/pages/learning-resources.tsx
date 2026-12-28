import { learnerBooks } from '@/lib/learner-release.mjs';
import { BookOpen, LockKeyhole, Monitor, Radical } from 'lucide-react';
import { ResourceShell } from '@/components/landing/ResourceShell';

type Book = {
  id: string;
  title: string;
  pages: number;
  chapters: { anchor: string; title: string }[];
};

const base = '/learning-resources/read';

export async function getStaticProps() {
  return { props: { books: learnerBooks() } };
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
        Read both books online for free without an account.
      </p>
      <p className="mt-4 max-w-2xl rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm leading-6 text-blue-950">
        These independent, curriculum-aligned books are not official or approved by KICD or KNEC.
        Subject teacher review is pending. Use the books alongside your teacher’s guidance.
      </p>
      <p className="mt-4 text-sm text-slate-600">
        Premium PDF access is KSh 300 per year for individuals and included for eligible learners
        under an active paid full-system school subscription. Downloads are currently unavailable.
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
                  <a href={file} aria-label={'Read ' + book.title} className="flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-3 text-white hover:bg-blue-800">
                    <BookOpen size={18} aria-hidden /> Read online
                  </a>
                  <span className="flex items-center gap-2 px-2 py-3 text-slate-600">
                    <LockKeyhole size={18} aria-hidden /> PDF downloads currently unavailable
                  </span>
                </div>
                <details className="mt-5 border-t border-slate-200">
                  <summary className="cursor-pointer pt-4 pb-2 font-semibold">Table of contents</summary>
                  <ol className="list-decimal pl-6 marker:text-slate-500">
                    {book.chapters.map(ch => <li key={ch.anchor}>
                      <a href={file + '#' + ch.anchor} className="block py-3 text-blue-800 hover:underline">{ch.title}</a>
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
