/* eslint-disable @next/next/no-html-link-for-pages -- Public reader uses ordinary links. */
import Head from 'next/head';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronLeft, ChevronRight, List, Maximize2, Minimize2, Search } from 'lucide-react';
import { Wordmark } from '@/components/Wordmark';
import { learnerBooks } from '@/lib/learner-release.mjs';
import type { GetStaticPaths, GetStaticProps } from 'next';

type Book = { id: string; title: string; pages: number; chapters: { anchor: string; title: string }[] };
const release = '/learning-resources/1.0.0-rc.5.1/';
export const getStaticPaths: GetStaticPaths = async () => ({
  paths: learnerBooks().map((book: Book) => ({ params: { bookId: book.id } })),
  fallback: false,
});
export const getStaticProps: GetStaticProps = async ({ params }) => {
  const book = learnerBooks().find((b: Book) => b.id === params?.bookId);
  return book ? { props: { book } } : { notFound: true };
};

const control = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:border-blue-400 hover:text-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed disabled:opacity-40';

export default function Reader({ book }: { book: Book }) {
  const [index, setIndex] = useState(0);
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [focus, setFocus] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const cleanup = useRef<(() => void) | null>(null);
  const title = book.chapters[index]?.title ?? book.title;
  const html = release + book.id + '.html';
  const find = useCallback((hash: string) => book.chapters.findIndex(ch => hash === '#' + ch.anchor || hash.startsWith('#' + ch.anchor + '-')), [book.chapters]);
  const go = useCallback((i: number) => {
    if (i < 0 || i >= book.chapters.length) return;
    setIndex(i);
    setExpanded(false);
    const anchor = '#' + book.chapters[i].anchor;
    window.history.replaceState(null, '', anchor);
    try {
      const doc = frame.current?.contentDocument;
      const element = doc?.getElementById(book.chapters[i].anchor);
      if (element) element.scrollIntoView({ block: 'start' });
      else if (frame.current) frame.current.src = html + anchor;
    } catch { if (frame.current) frame.current.src = html + anchor; }
  }, [book.chapters, html]);
  useEffect(() => {
    function syncHash() {
      const i = find(window.location.hash);
      if (i >= 0) go(i);
    }
    syncHash();
    window.addEventListener('hashchange', syncHash);
    return () => { window.removeEventListener('hashchange', syncHash); cleanup.current?.(); };
  }, [find, go]);
  useEffect(() => {
    const exit = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { setFocus(false); setExpanded(false); } };
    window.addEventListener('keydown', exit);
    return () => window.removeEventListener('keydown', exit);
  }, []);
  function bindFrame() {
    cleanup.current?.();
    const doc = frame.current?.contentDocument;
    const view = frame.current?.contentWindow;
    if (!doc || !view) return;
    setLoaded(true);
    let scrolling = 0;
    const refresh = () => {
      if (scrolling) return;
      scrolling = window.requestAnimationFrame(() => {
        scrolling = 0;
        let active = 0;
        for (let i = 0; i < book.chapters.length; i++) {
          const section = doc.getElementById(book.chapters[i].anchor);
          if (section && section.getBoundingClientRect().top < 120) active=i;
        }
        setIndex(active);
      });
    };
    const click = (event: MouseEvent) => {
      const target = event.target as Element | null;
      const a = target?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a) return;
      const href = a.getAttribute('href') ?? '';
      if (href.startsWith('#')) {
        const i = find(href);
        if (i >= 0) setIndex(i);
        return;
      }
      event.preventDefault();
      // The immutable learner HTML has only audited external source citations.
      const url = new URL(href, window.location.origin);
      if (url.protocol === 'https:' && ['commons.wikimedia.org','creativecommons.org'].includes(url.hostname))
        window.open(url.href, '_blank', 'noopener,noreferrer');
    };
    view.addEventListener('scroll', refresh, { passive: true });
    doc.addEventListener('click', click);
    const requested = find(window.location.hash);
    if (requested >= 0) go(requested);
    else refresh();
    cleanup.current = () => { view.removeEventListener('scroll', refresh); doc.removeEventListener('click', click); if(scrolling) window.cancelAnimationFrame(scrolling); };
  }

  return (
    <div className="min-h-dvh bg-[#f0f4fa] text-slate-900">
      <Head><title>{book.title} · Skulbase Reader</title><meta name="description" content={'Read the Grade 10 ' + book.title + ' learner book for free.'} /></Head>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3 px-4 py-3 md:px-7">
          <div className="flex items-center gap-3">
            <a href="/learning-resources" className={control} aria-label="Back to library"><ArrowLeft size={18} aria-hidden/><span className="hidden sm:inline">Library</span></a>
            <div className="hidden text-xl font-extrabold sm:block"><Wordmark /></div>
          </div>
          <div className="min-w-0 flex-1 text-right sm:text-left">
            <p className="text-[11px] font-bold uppercase tracking-widest text-blue-700">Grade 10 · Study book</p>
            <h1 className="truncate text-base font-extrabold sm:text-lg">{book.title}</h1>
          </div>
          <span className="hidden rounded-full bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 md:inline-flex"><Check size={15} className="mr-1" aria-hidden/> Free online</span>
        </div>
      </header>
      <div className="mx-auto max-w-[1600px] px-2 py-3 sm:px-4 lg:px-7">
        <section aria-label="Reading controls" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm sm:p-3">
          <div className="flex min-w-0 grow items-center gap-2">
            <button className={control + ' lg:hidden'} type="button" onClick={() => {setExpanded(x => !x);setFocus(false)}} aria-expanded={expanded} aria-controls="reader-chapters"><List size={18} aria-hidden/><span>Chapters</span></button>
            <div className="min-w-0 flex-1 px-1">
              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-500">
                <span>Chapter {index+1} / {book.chapters.length}</span><span className="hidden sm:inline">{book.pages} pages</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label="Current chapter" aria-valuemin={1} aria-valuemax={book.chapters.length} aria-valuenow={index+1}><div className="h-full rounded-full bg-blue-600" style={{width: ((index+1)/book.chapters.length*100)+'%'}}/></div>
              <p className="mt-1 max-w-[390px] truncate text-xs font-bold sm:text-sm" aria-live="polite">{title}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button className={control} aria-label="Previous chapter" onClick={() => go(index-1)} disabled={index===0}><ChevronLeft size={19} aria-hidden/><span className="hidden md:inline">Previous</span></button>
            <button className={control} aria-label="Next chapter" onClick={() => go(index+1)} disabled={index===book.chapters.length-1}><span className="hidden md:inline">Next</span><ChevronRight size={19} aria-hidden/></button>
            <button className={control.replace('inline-flex', '') + ' hidden md:inline-flex'} title="Toggle reading width" onClick={() => setNarrow(x=>!x)} aria-pressed={narrow}>{narrow ? 'Wider' : 'Reading width'}</button>
            <button className={control} onClick={() => {setFocus(x=>!x);setExpanded(false)}} aria-pressed={focus} title={focus?'Exit focus':'Focus mode'}>{focus?<Minimize2 size={18} aria-hidden/>:<Maximize2 size={18} aria-hidden/>}<span className="hidden sm:inline">{focus?'Exit focus':'Focus'}</span><span className="sr-only sm:hidden">{focus?'Exit focus':'Focus mode'}</span></button>
          </div>
        </section>
        <div className={'grid gap-3 lg:gap-5 '+(focus?'grid-cols-1':'grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)]')}>
          <aside id="reader-chapters" className={(focus?'hidden':expanded?'block':'hidden lg:block')+' min-w-0 rounded-2xl border border-slate-200 bg-white shadow-sm'}>
            <div className="p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold"><BookOpen size={18} className="text-blue-700" aria-hidden/> Table of contents</div>
                <button className={control+' lg:hidden'} onClick={()=>setExpanded(false)} aria-label="Close chapter list"><ChevronLeft size={18}/></button>
              </div>
              <label className="mt-3 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-500 focus-within:ring-2 focus-within:ring-blue-500"><Search size={17} aria-hidden/><input className="min-w-0 w-full bg-transparent py-1 text-sm text-slate-900 outline-none" type="search" placeholder="Find a chapter" aria-label="Search chapters" value={search} onChange={e => setSearch(e.target.value)}/></label>
            </div>
            <nav aria-label="Book chapters" className="max-h-[min(55vh,560px)] overflow-y-auto px-2 pb-4 lg:max-h-[calc(100dvh-250px)]">
              {book.chapters.map((ch,i)=>({ch,i})).filter(({ch})=>ch.title.toLowerCase().includes(search.toLowerCase())).map(({ch,i})=>
                <a key={ch.anchor} href={'#'+ch.anchor} aria-current={index===i?'location':undefined} onClick={e=>{e.preventDefault();go(i)}} className={'flex min-h-12 items-center gap-3 rounded-xl px-3 py-2.5 text-sm focus-visible:outline-2 focus-visible:outline-blue-700 '+(index===i?'bg-blue-50 font-bold text-blue-800':'text-slate-700 hover:bg-slate-50')}>
                  <span className={'grid size-8 shrink-0 place-items-center rounded-lg text-xs font-bold '+(index===i?'bg-blue-700 text-white':'bg-slate-100 text-slate-600')}>{String(i+1).padStart(2,'0')}</span><span className="flex-1">{ch.title}</span>{index===i&&<ChevronRight size={16} aria-hidden/>}
                </a>)}
              {!book.chapters.some(ch=>ch.title.toLowerCase().includes(search.toLowerCase()))&&<p className="px-3 py-4 text-sm text-slate-500">No matching chapters.</p>}
            </nav>
          </aside>
          <main className="min-w-0 rounded-2xl border border-slate-200 bg-slate-100 p-1.5 shadow-sm sm:p-3 lg:p-4">
            <div className={'mx-auto overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm '+(narrow?'max-w-[840px]':'max-w-[1180px]')}>
              {!loaded && <p className="px-4 py-3 text-sm text-slate-600" role="status">Opening your book…</p>}
              <iframe ref={frame} onLoad={bindFrame} src={html} sandbox="allow-same-origin" title={book.title+' learner textbook'} className="block w-full border-0" style={{height:'max(380px, calc(100dvh - 220px))'}} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 px-2 pt-3 text-xs font-medium text-slate-600">
              <span>Independent Skulbase learning resource · Subject teacher review pending</span>
              <a href={html} className="inline-flex min-h-9 items-center gap-1 font-semibold text-blue-800 underline">Open book directly <ArrowRight size={14} aria-hidden/></a>
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
