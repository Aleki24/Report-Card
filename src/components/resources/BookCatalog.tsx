/* eslint-disable @next/next/no-html-link-for-pages */
import { BookOpen, LockKeyhole } from 'lucide-react';
import type { Book } from './BookReader';

export default function BookCatalog({books, libraryHref = '/learning-resources', signedIn = false, roleLabel}: {books:Book[]; libraryHref?:string; signedIn?:boolean; roleLabel?:string}) {
  if (!books.length) return <div><h1 className="text-3xl font-bold">Learning resources</h1><p className="mt-4">No books published yet.</p></div>;
  return <>
    <p className="mb-3 text-sm font-bold uppercase tracking-widest text-blue-700">{signedIn?'My learning library':'Learning resources'}</p>
    <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">{signedIn?roleLabel ?? 'My Grade 10 books':'Grade 10 study books'}</h1>
    <p className="mt-3 max-w-2xl text-base text-slate-600 dark:text-slate-300">{signedIn?'Read free Skulbase learner books without leaving your account. School resources remain separate.':'Read both books online for free without an account.'}</p>
    <p className="mt-3 max-w-3xl rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm leading-6 text-blue-950 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-100">
      These independent, curriculum-aligned books are not official or approved by KICD or KNEC. Subject teacher review is pending. Use the books alongside your teacher’s guidance.
    </p>
    <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">Premium PDF access is KSh 300 per year for individuals and included for eligible learners under an active paid full-system school subscription. Downloads are currently unavailable.</p>
    <nav aria-label="Browse by grade and subject" className="my-5 flex flex-wrap items-center gap-2">
      <a href="#grade-10" className="rounded-full bg-slate-900 px-4 py-2.5 text-sm font-bold text-white">Grade 10</a>
      {books.map(book=><a key={book.id} href={'#'+book.id} className="rounded-full border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:border-blue-600">{book.title}</a>)}
    </nav>
    <section id="grade-10" aria-label="Grade 10" className="grid items-start gap-5 lg:grid-cols-2">
      {books.map(book=>{
        const file=libraryHref+'/read/'+book.id;
        return <article key={book.id} id={book.id} className="min-w-0 scroll-mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm target:ring-2 target:ring-blue-600 dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center gap-4 bg-slate-100 p-4 dark:bg-slate-800">
            <a href={file} aria-label={'Read '+book.title+' from its front cover'} className="shrink-0 rounded-md shadow-md">
              <img src={'/images/books/'+book.id+'-front.svg'} alt={book.title+' Grade 10 front cover'} className="block w-28 rounded-md sm:w-36" />
            </a>
            <div className="min-w-0 py-1">
              <p className="text-[10px] font-bold tracking-wide text-blue-800 dark:text-blue-200">GRADE 10 · SUPPLEMENTAL PREVIEW</p>
              <h2 className="mt-2 text-xl font-bold text-slate-900 dark:text-white">{book.title}</h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{book.chapters.length} chapters · {book.pages} pages + covers</p>
              <a href={file} aria-label={'Read '+book.title} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-blue-700 px-3 py-2.5 text-sm font-bold text-white hover:bg-blue-800"><BookOpen size={17} aria-hidden/> Read online</a>
            </div>
          </div>
          <div className="p-4">
            <span className="flex items-center gap-2 text-sm font-semibold text-slate-600 dark:text-slate-300"><LockKeyhole size={17} aria-hidden/> PDF downloads currently unavailable</span>
            <details className="mt-4 border-t border-slate-200 dark:border-slate-700">
              <summary className="cursor-pointer pt-3 pb-2 font-semibold">Table of contents</summary>
              <ol className="list-decimal pl-6 marker:text-slate-500">
                {book.chapters.map(ch=><li key={ch.anchor}><a href={file+'#'+ch.anchor} className="block py-3 text-blue-800 hover:underline dark:text-blue-200">{ch.title}</a></li>)}
              </ol>
            </details>
          </div>
        </article>
      })}
    </section>
  </>;
}
