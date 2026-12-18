import { useState, type ReactNode } from 'react';
import { ArrowRight, BookOpen, CalendarDays, CheckCircle2, ClipboardPenLine, RefreshCw, Search } from 'lucide-react';
import { getExamTypeLabel } from '@/lib/exam-types';
import { teacherPapers, teachingHint, termLabel } from '@/lib/marks/teaching';
import { InlineLoadingSkeleton } from '@/components/dashboard/LoadingSkeleton';
import { LoadError } from './mark-setup/parts';
import type { ExamSlot, Term } from './mark-setup/model';

interface Props {
  view: 'setup' | 'results' | 'publish';
  terms: Term[];
  term?: Term;
  papers: ExamSlot[];
  windows: ReadonlyMap<string, string>;
  busy: boolean;
  error: string;
  lastId: string;
  request: ReactNode;
  onTerm: (id: string) => void;
  onPick: (paper: ExamSlot) => void;
  onRefresh: () => void;
}

export function SubjectPapers({ view, terms, term, papers, windows, busy, error, lastId, request, onTerm, onPick, onRefresh }: Props) {
  const [query, setQuery] = useState('');
  const rows = teacherPapers(papers, term?.id ?? '', windows, view === 'publish');
  const visible = rows.filter(p => [p.subject_name, p.grade_stream_name, p.grade_name, getExamTypeLabel(p.exam_type), p.name]
    .join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const hint = teachingHint(term, terms, view === 'publish' && papers.some(p => p.term_id === term?.id));
  const assigned = [...new Set(term?.teaching ?? [])].sort();
  const change = (id: string) => { setQuery(''); onTerm(id); };
  return (
    <section className="space-y-4" aria-label="My papers">
      <div className="relative isolate overflow-hidden rounded-3xl bg-gradient-to-br from-[#102653] via-[#174497] to-[#036a82] p-5 text-white sm:p-6">
        <div aria-hidden className="absolute -right-16 -top-32 -z-10 size-80 rounded-full border-[40px] border-white/5 ring-[38px] ring-white/5" />
        <div className="flex flex-col justify-between gap-5 md:flex-row md:items-center">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-cyan-100"><BookOpen size={16} /> My subjects</div>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-white">{view === 'setup' ? 'My mark sheets' : view === 'results' ? 'Results and analysis' : 'Release my papers'}</h2>
            <p className="mt-1 text-sm text-blue-50">{view === 'publish' ? 'Review each paper before sharing marks with learners.' : 'Choose a term to see your assigned classes and papers.'}</p>
          </div>
          <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold md:w-60">
            <span className="flex items-center gap-1.5"><CalendarDays size={15} /> School term</span>
            <select className="h-11 w-full rounded-xl border-0 bg-white px-3 text-sm font-semibold text-slate-900" value={term?.id ?? ''} disabled={!terms.length} onChange={e => change(e.target.value)}>
              {!terms.length && <option value="">{busy ? 'Loading…' : 'No terms yet'}</option>}
              {[...terms].reverse().map(t => <option key={t.id} value={t.id}>{termLabel(t)}</option>)}
            </select>
          </label>
        </div>
        {!!assigned.length && <div className="mt-4 flex flex-wrap gap-2 border-t border-white/20 pt-4">
          {assigned.map(item => <span key={item} className="rounded-xl bg-white/15 px-3 py-1.5 text-xs font-semibold">{item}</span>)}
        </div>}
      </div>
      {busy ? <InlineLoadingSkeleton rows={4} /> : error ? <LoadError message={error} onRetry={onRefresh} /> : !rows.length ? (
        <div className="grid gap-4 lg:grid-cols-[1.45fr_1fr]">
          <div className="card flex flex-col items-start gap-3 p-5 sm:p-7" role="status">
            <span className="grid size-12 place-items-center rounded-2xl bg-blue-500/10 text-blue-600 dark:text-blue-300"><ClipboardPenLine size={25} /></span>
            <h3 className="text-xl font-bold tracking-tight">{hint.title}</h3>
            <p className="max-w-lg text-sm leading-relaxed text-muted-foreground">{hint.text}</p>
            <div className="mt-1 flex flex-wrap gap-2">
              {hint.other && <button type="button" className="btn-primary" onClick={() => hint.other && change(hint.other.id)}>View {termLabel(hint.other)} <ArrowRight size={16} /></button>}
              <button type="button" className="btn-secondary" onClick={onRefresh}><RefreshCw size={15} /> Refresh papers</button>
            </div>
          </div>
          <div className="card p-5 sm:p-7">
            <h3 className="font-bold">How marking works</h3>
            <ol className="mt-4 space-y-4">
              {[
                ['Choose a paper', 'Check the subject, class and term.'],
                ['Enter marks', 'Save scores and check missing entries.'],
                ['Review and release', 'Check your results before learners see them.'],
              ].map(([title, body], i) => <li key={title} className="flex gap-3 text-sm">
                <span className={'grid size-8 shrink-0 place-items-center rounded-xl font-bold ' + ['bg-blue-500/10 text-blue-600 dark:text-blue-300', 'bg-violet-500/10 text-violet-600 dark:text-violet-300', 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'][i]}>{i + 1}</span>
                <div><p className="font-semibold">{title}</p><p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{body}</p></div>
              </li>)}
            </ol>
          </div>
        </div>
      ) : (
        <>
          {request}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-bold">{rows.length} {rows.length === 1 ? 'paper' : 'papers'} · {term && termLabel(term)}</h3>
            {rows.length > 4 && <label className="flex w-full items-center gap-2 rounded-xl border border-border bg-card px-3 sm:w-72">
              <Search size={16} aria-hidden /><input type="search" className="h-11 min-w-0 flex-1 bg-transparent text-sm" aria-label="Find a paper" placeholder="Subject, class or exam" value={query} onChange={e => setQuery(e.target.value)} />
            </label>}
          </div>
          {!visible.length && <button type="button" className="btn-secondary" onClick={() => setQuery('')}>No matches · Clear search</button>}
          <div className={'grid gap-3 ' + (visible.length > 2 ? 'sm:grid-cols-2 xl:grid-cols-3' : visible.length === 2 ? 'sm:grid-cols-2' : '')}>
            {visible.map(p => {
              const open = windows.get(p.grade_id) === p.exam_type;
              const resume = view === 'setup' && p.id === lastId;
              return <button type="button" key={p.id} onClick={() => onPick(p)} className="card group flex min-w-0 flex-col items-stretch gap-3 p-5 text-left transition hover:border-primary/50 hover:shadow-md focus-visible:ring-2 focus-visible:ring-primary">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                  <span className="rounded-lg bg-primary/10 px-2.5 py-1.5 text-primary">{p.grade_stream_name || p.grade_name}</span>
                  {p.status === 'APPROVED' ? <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-300"><CheckCircle2 size={14} /> Released</span> :
                    <span className={open ? 'text-emerald-700 dark:text-emerald-300' : 'text-muted-foreground'}>{open ? 'Marking now' : 'Not released'}</span>}
                </div>
                <span className="break-words text-lg font-bold">{p.subject_name}</span>
                <span className="-mt-2 text-sm text-muted-foreground">{getExamTypeLabel(p.exam_type)} · Out of {p.max_score}</span>
                <span className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-3 text-sm font-semibold text-primary">
                  {resume ? 'Continue marking' : view === 'setup' ? 'Open mark sheet' : view === 'results' ? 'View results' : 'Review paper'}<ArrowRight size={16} />
                </span>
              </button>;
            })}
          </div>
        </>
      )}
    </section>
  );
}
