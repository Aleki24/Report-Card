/* eslint-disable @next/next/no-html-link-for-pages -- Public reader uses ordinary links. */
'use client';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, ChevronLeft, ChevronRight, ChevronsUp, ChevronsDown, List, Maximize2, Minimize2, Search } from 'lucide-react';

export type Book = { id: string; title: string; pages: number; chapters: { anchor: string; title: string }[] };
const release = '/learning-resources/1.0.0-rc.5.3/';
const control = 'inline-flex min-h-10 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700 transition hover:border-blue-400 hover:text-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed disabled:opacity-40';

export default function BookReader({ book, libraryHref = '/learning-resources', accountLabel, accountControl }: { book: Book; libraryHref?: string; accountLabel?: string; accountControl?: ReactNode }) {
  const [index, setIndex] = useState(0);
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [focus, setFocus] = useState(false);
  const [hideControls, setHideControls] = useState(false);
  const immersive = focus || hideControls;
  const [largerText, setLargerText] = useState(0);
  const [wide, setWide] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const cleanup = useRef<(() => void) | null>(null);
  const boundDocument = useRef<Document | null>(null);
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
    return () => { window.removeEventListener('hashchange', syncHash); cleanup.current?.(); boundDocument.current=null; };
  }, [find, go]);
  useEffect(() => {
    const exit = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { setFocus(false); setExpanded(false); setHideControls(false); } };
    window.addEventListener('keydown', exit);
    return () => window.removeEventListener('keydown', exit);
  }, []);
  function styleFrame(doc: Document, isWide: boolean, size: number) {
    let style = doc.getElementById('skulbase-reader-presentation') as HTMLStyleElement | null;
    if (!style) {
      style = doc.createElement('style'); style.id = 'skulbase-reader-presentation';
      doc.head.appendChild(style);
    }
    const desktopText = 20 + size * 2;
    const mobileText = 17 + size * 2;
    // Screen-only presentation: the exact original book and its print styling remain unchanged.
    style.textContent = `@media screen {
      body { background: #edf2f7; }
      body > nav { display:none !important; }
      body > main > section.book-cover { width:100%; max-width:760px; margin:0 auto 10px; padding:0; }
      body > main > section { max-width: ${isWide ? '1180px' : '820px'}; width: calc(100% - 12px); margin: 6px auto 14px; padding: clamp(18px, 3.2vw, 42px); scroll-margin-top: 6px; }
      .pagebody { font-size: ${desktopText}px; line-height: 1.48; }
      .pagebody h2.topicname { scroll-margin-top: 8px; }
      .plate figure svg { max-width: 580px; }
      @media (max-width: 650px) {
        body > main > section { width: 100%; margin: 4px auto 10px; padding: 14px 4.5vw; overflow-wrap: anywhere; }
        .pagebody { font-size: ${mobileText}px; line-height: 1.48; }
        table { overflow-wrap:anywhere; }
      }
    }`;
  }
  useEffect(() => {
    const doc = frame.current?.contentDocument;
    if (doc && loaded) styleFrame(doc, wide, largerText);
  }, [wide, largerText, loaded]);

  function bindFrame() {
    const doc = frame.current?.contentDocument;
    const view = frame.current?.contentWindow;
    if (!doc || !view || !doc.getElementById(book.chapters[0]?.anchor ?? 'invalid')) return false;
    if (boundDocument.current === doc) return true;
    cleanup.current?.();
    boundDocument.current=doc;
    styleFrame(doc, wide, largerText);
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
    const escapeFocus = (event: KeyboardEvent) => { if (event.key === 'Escape') { setFocus(false); setExpanded(false); setHideControls(false); } };
    doc.addEventListener('keydown', escapeFocus);
    const requested = find(window.location.hash);
    if (requested >= 0) go(requested);
    else refresh();
    cleanup.current = () => { view.removeEventListener('scroll', refresh); doc.removeEventListener('click', click); doc.removeEventListener('keydown', escapeFocus); if(scrolling) window.cancelAnimationFrame(scrolling); };
    return true;
  }
  // An iframe served from cache can finish loading before React hydrates.
  // Bind it on mount as well as onLoad, without a permanently visible loading row.
  useEffect(() => {
    if (bindFrame()) return;
    const timer=window.setInterval(() => { if (bindFrame()) window.clearInterval(timer); }, 200);
    const cap=window.setTimeout(() => window.clearInterval(timer), 15000);
    return () => {window.clearInterval(timer);window.clearTimeout(cap);};
  }, [html]);
  function goSpecial(target: 'contents' | 'glossary') {
    setExpanded(false);
    frame.current?.contentDocument?.getElementById(target)?.scrollIntoView({block:'start'});
  }

  return (
    <div className="flex h-dvh min-h-0 flex-col overflow-hidden bg-[#f0f4fa] text-slate-900">

      <div className={'relative mx-auto flex w-full min-h-0 flex-1 flex-col '+(immersive?'max-w-none p-0.5':'max-w-[1800px] p-1 sm:px-2')}>
        {!hideControls && <header aria-label="Reading controls" className="mb-1 flex shrink-0 flex-wrap items-center justify-between gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
          <div className="flex min-w-0 grow items-center gap-1.5">
            <a href={libraryHref} className={control} aria-label="Back to library"><ArrowLeft size={17} aria-hidden/><span className="hidden xl:inline">{accountLabel?'My library':'Library'}</span></a>
            <button className={control+' lg:hidden'} onClick={()=>{setExpanded(x=>!x);setFocus(false)}} aria-expanded={expanded} aria-controls="reader-chapters"><List size={17} aria-hidden/><span>Chapters</span></button>
            {focus && <button className={control.replace('inline-flex','')+' hidden lg:inline-flex'} onClick={()=>setFocus(false)} aria-label="Show chapter list"><List size={17} aria-hidden/></button>}
            <div className="min-w-0 flex-1 pl-1">
              <div className="flex items-baseline gap-2"><h1 className="truncate text-sm font-extrabold leading-4">{book.title}</h1><span className="hidden xl:inline text-[10px] font-bold text-blue-700">{accountLabel ?? 'GRADE 10'}</span></div>
              <p className="truncate text-[11px] font-semibold text-slate-600" aria-live="polite">Chapter {index+1} / {book.chapters.length} · {title}</p>
              <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label="Current chapter" aria-valuemin={1} aria-valuemax={book.chapters.length} aria-valuenow={index+1}><div className="h-full rounded-full bg-blue-600" style={{width: ((index+1)/book.chapters.length*100)+'%'}}/></div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <button className={control} onClick={()=>go(index-1)} aria-label="Previous chapter" disabled={index===0}><ChevronLeft size={18} aria-hidden/></button>
            <button className={control} onClick={()=>go(index+1)} aria-label="Next chapter" disabled={index===book.chapters.length-1}><ChevronRight size={18} aria-hidden/></button>
            <button className={control.replace('inline-flex','')+' hidden lg:inline-flex'} onClick={()=>setWide(x=>!x)} aria-pressed={wide} aria-label="Toggle page width">{wide?'Wide':'Compact'}</button>
            <button className={control} onClick={()=>setLargerText(n=>Math.max(-1,n-1))} disabled={largerText<=-1} aria-label="Decrease text size">A−</button>
            <button className={control} onClick={()=>setLargerText(n=>Math.min(3,n+1))} disabled={largerText>=3} aria-label="Increase text size">A+</button>
            <button className={control} onClick={()=>{setFocus(x=>!x);setExpanded(false)}} aria-pressed={focus} aria-label={focus?'Exit focus':'Focus mode'}>{focus?<Minimize2 size={17}/>:<Maximize2 size={17}/>}<span className="hidden xl:inline">{focus?'Exit focus':'Focus'}</span></button>
            <button className={control+' border-blue-300 text-blue-800'} aria-label="Hide controls" onClick={()=>{setHideControls(true);setExpanded(false)}}><ChevronsUp size={17}/><span className="hidden sm:inline">Hide</span></button>
            {accountControl}
          </div>
        </header>}
        {hideControls && <button type="button" className="absolute right-3 top-3 z-30 flex min-h-10 items-center gap-1 rounded-full border border-blue-300 bg-white/95 px-3 py-2 text-xs font-bold text-blue-900 shadow-md focus-visible:ring-2 focus-visible:ring-blue-700" onClick={()=>setHideControls(false)} aria-label="Show controls"><ChevronsDown size={17}/> Show controls</button>}
        <div className={'relative grid min-h-0 flex-1 gap-2 '+(immersive?'grid-cols-1':'grid-cols-1 lg:grid-cols-[248px_minmax(0,1fr)]')}>
          <aside id="reader-chapters" className={(immersive?'hidden':expanded?'absolute inset-x-0 top-0 z-20 flex lg:static':'hidden lg:flex')+' min-h-0 min-w-0 max-h-full flex-col rounded-xl border border-slate-200 bg-white shadow-sm'}>
            <div className="shrink-0 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold"><BookOpen size={18} className="text-blue-700" aria-hidden/> Table of contents</div>
                <button className={control+' lg:hidden'} onClick={()=>setExpanded(false)} aria-label="Close chapter list"><ChevronLeft size={18}/></button>
              </div>
              <label className="mt-2 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-500 focus-within:ring-2 focus-within:ring-blue-500"><Search size={17} aria-hidden/><input className="min-w-0 w-full bg-transparent py-1 text-sm text-slate-900 outline-none" type="search" placeholder="Find a chapter" aria-label="Search chapters" value={search} onChange={e => setSearch(e.target.value)}/></label>
              <div className="mt-2 flex flex-wrap gap-2 text-xs"><button className="min-h-9 rounded-lg bg-slate-100 px-2 font-semibold" onClick={()=>goSpecial('contents')}>Contents</button><button className="min-h-9 rounded-lg bg-slate-100 px-2 font-semibold" onClick={()=>goSpecial('glossary')}>Glossary</button></div>
            </div>
            <nav aria-label="Book chapters" className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
              {book.chapters.map((ch,i)=>({ch,i})).filter(({ch})=>ch.title.toLowerCase().includes(search.toLowerCase())).map(({ch,i})=>
                <a key={ch.anchor} href={'#'+ch.anchor} aria-current={index===i?'location':undefined} onClick={e=>{e.preventDefault();go(i)}} className={'flex min-h-12 items-center gap-3 rounded-xl px-3 py-2.5 text-sm focus-visible:outline-2 focus-visible:outline-blue-700 '+(index===i?'bg-blue-50 font-bold text-blue-800':'text-slate-700 hover:bg-slate-50')}>
                  <span className={'grid size-8 shrink-0 place-items-center rounded-lg text-xs font-bold '+(index===i?'bg-blue-700 text-white':'bg-slate-100 text-slate-600')}>{String(i+1).padStart(2,'0')}</span><span className="flex-1">{ch.title}</span>{index===i&&<ChevronRight size={16} aria-hidden/>}
                </a>)}
              {!book.chapters.some(ch=>ch.title.toLowerCase().includes(search.toLowerCase()))&&<p className="px-3 py-4 text-sm text-slate-500">No matching chapters.</p>}
            </nav>
          </aside>
          <main className={'flex min-h-0 min-w-0 flex-col rounded-xl border border-slate-200 bg-slate-100 shadow-sm ' + (immersive ? 'p-0.5' : 'p-1 sm:p-2')}>
            <div className={'relative mx-auto flex w-full min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm '+(wide?'max-w-none':'max-w-[900px]')}>
              {!loaded && <p className="pointer-events-none absolute right-2 top-2 z-20 rounded-full bg-white/90 px-3 py-1 text-xs text-slate-600 shadow-sm" role="status">Opening your book…</p>}
              <iframe ref={frame} onLoad={bindFrame} src={html} sandbox="allow-same-origin" title={book.title+' learner textbook'} className="block h-full min-h-0 w-full flex-1 border-0" />
            </div>
            <div className={(immersive ? 'hidden' : 'hidden lg:flex') + ' shrink-0 flex-wrap items-center justify-between gap-2 px-2 pt-1 text-xs font-medium text-slate-600'}>
              <span>Independent Skulbase learning resource · Subject teacher review pending</span>
              <a href={html} className="inline-flex min-h-9 items-center gap-1 font-semibold text-blue-800 underline">Open book directly <ArrowRight size={14} aria-hidden/></a>
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
