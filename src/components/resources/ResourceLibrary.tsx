'use client';

import { PublicBooksLink } from '@/components/resources/PublicBooksLink';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
    ArrowLeft,
    ArrowRight,
    BookOpen,
    CheckCircle2,
    ChevronRight,
    LibraryBig,
    Pencil,
    Plus,
    Search,
} from 'lucide-react';
import PageHeader from '@/components/dashboard/PageHeader';
import { NoteBody, StudyDownloads } from './NoteBody';
import { ResourceEditor } from './ResourceEditor';
import {
    COVERS,
    coverLines,
    audienceLabel,
    blankDraft,
    chapterLabel,
    subCount,
    editDraft,
    libraryUrl,
    shelves,
    type Book,
    type Detail,
    type Draft,
    type Library,
} from '@/lib/study-resources';

async function request<T>(url: string, body?: unknown): Promise<T> {
    const res = await fetch(url, {
        cache: 'no-store',
        ...(body
            ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
            : {}),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Could not open your resources.');
    return json.data;
}
function CoverArt({ book }: { book: Book }) {
    const theme = COVERS[book.cover];
    return (
        <div
            aria-hidden
            className="relative isolate flex aspect-[4/5] w-full flex-col overflow-hidden rounded-2xl p-[9%] text-white shadow-md"
            style={{ background: 'linear-gradient(140deg,' + theme.ink + ' 30%, ' + theme.accent + ' 190%)' }}
        >
            <svg
                className="absolute inset-x-0 bottom-0 -z-10 w-full"
                viewBox="0 0 180 142"
                fill="none"
                stroke={theme.accent}
            >
                {coverLines.map((d) => (
                    <path key={d} opacity={0.75} d={d} />
                ))}
            </svg>
            <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-[.14em] uppercase">
                <BookOpen size={15} />
                Skulbase
            </div>
            <span className="mt-3 line-clamp-3 text-left text-lg leading-tight font-bold tracking-tight [overflow-wrap:anywhere]">
                {book.subject}
            </span>
            <span className="mt-auto self-start rounded-lg bg-black/35 px-2 py-1 text-xs font-semibold">
                {book.grade}
            </span>
        </div>
    );
}
const message = (e: unknown) => (e instanceof Error ? e.message : 'Please check your connection.');
export default function ResourceLibrary({
    owner = false,
    initialSubject = '',
    bookLibraryHref = '/dashboard/learning-resources',
}: {
    owner?: boolean;
    initialSubject?: string;
    bookLibraryHref?: string;
}) {
    const url = libraryUrl(owner);
    const [library, setLibrary] = useState<Library>();
    const [pending, wait] = useState(false);
    const [error, warn] = useState('');
    const [notice, notify] = useState('');
    const [detail, open] = useState<Detail>();
    const [topic, pick] = useState(0);
    const [part, read] = useState<number | null>(null);
    const [font, size] = useState(18);
    const [draft, edit] = useState<Draft>();
    const [filter, search] = useState('');
    const [subject, choose] = useState(initialSubject);
    const [full, expand] = useState(!!initialSubject);
    const queue = useRef(Promise.resolve());
    const load = useCallback(
        async (signal?: AbortSignal) => {
            wait(true);
            warn('');
            try {
                const data = await request<Library>(url);
                if (!signal?.aborted) setLibrary(data);
            } catch (e) {
                if (!signal?.aborted) {
                    setLibrary(undefined);
                    warn(message(e));
                }
            } finally {
                if (!signal?.aborted) wait(false);
            }
        },
        [url],
    );
    useEffect(() => {
        const ac = new AbortController();
        void load(ac.signal);
        return () => ac.abort();
    }, [load]);
    const top = () => window.scrollTo({ top: 0 });
    const goBack = () => {
        open(undefined);
        read(null);
        warn('');
        edit(undefined);
        top();
    };
    const visit = async (book: Book) => {
        if (pending) return;
        wait(true);
        warn('');
        notify('');
        try {
            await queue.current;
            const data = await request<Detail>(url + '?id=' + book.id + '&outline=1');
            open(data);
            read(null);
            top();
        } catch (e) {
            warn(message(e));
        } finally {
            wait(false);
        }
    };
    function turn(index: number, finished = false) {
        if (!detail) return;
        pick(0);
        read(finished ? null : index);
        top();
        warn('');
        if (owner) return;
        const progress = { chapter: index, finished };
        const { id, revision } = detail;
        open({ ...detail, progress });
        queue.current = queue.current
            .then(async () => {
                await request(url, { id, revision, ...progress });
                setLibrary(
                    (old) =>
                        old && { ...old, books: old.books.map((b) => (b.id === id ? { ...b, progress } : b)) },
                );
            })
            .catch(() => warn('Your place could not be saved. Refresh the library to check for updates.'));
    }
    const save = async (next: Draft) => {
        const { id } = await request<{ id: string }>(url, next);
        choose('');
        search('');
        expand(false);
        notify(next.published ? 'Notes published to the selected schools.' : 'Saved as a private draft.');
        return id;
    };
    if (draft && library?.catalogue)
        return (
            <ResourceEditor
                initial={draft}
                catalogue={library.catalogue}
                save={save}
                close={() => {
                    goBack();
                    void load();
                }}
            />
        );
    const alert = error && (
        <p role="alert" className="rounded-2xl border border-destructive/30 bg-card p-4 text-sm text-destructive">
            {error}
        </p>
    );
    if (detail) {
        const theme = COVERS[detail.cover];
        const chapter = part === null ? null : detail.chapters[part];
        const topics = chapter?.subStrands ?? [];
        const selected = topics[topic];
        const more = topic + 1 < topics.length;
        const body = [topic === 0 && chapter?.body, selected && '## ' + selected.title, selected?.body]
            .filter(Boolean)
            .join('\n\n');
        const resume = detail.progress && !detail.progress.finished ? detail.progress.chapter : 0;
        const last = part === detail.chapters.length - 1;
        return (
            <div className="mx-auto w-full max-w-4xl space-y-5 pb-10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                        className="btn-secondary"
                        onClick={() => {
                            if (chapter) {
                                read(null);
                                top();
                            } else goBack();
                        }}
                    >
                        <ArrowLeft size={17} />
                        {chapter ? 'Contents' : 'Resources'}
                    </button>
                    {chapter ? (
                        <div className="flex gap-2">
                            {[-2, 2].map((n) => (
                                <button
                                    className="btn-secondary"
                                    key={n}
                                    disabled={font + n < 16 || font + n > 26}
                                    onClick={() => size(font + n)}
                                    aria-label={n > 0 ? 'Larger text' : 'Smaller text'}
                                >
                                    {n > 0 ? 'A+' : 'A−'}
                                </button>
                            ))}
                        </div>
                    ) : (
                        owner && (
                            <button className="btn-primary" onClick={() => edit(editDraft(detail))}>
                                <Pencil size={16} />
                                Manage book
                            </button>
                        )
                    )}
                </div>
                {alert}
                {chapter && part !== null ? (
                    <article className="mx-auto max-w-[42rem] space-y-6 [overflow-wrap:anywhere]">
                        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                            <div
                                className="h-full bg-primary"
                                style={{ width: (100 * (part + 1)) / detail.chapter_count + '%' }}
                            />
                        </div>
                        <header>
                            <p className="text-sm font-semibold text-primary">
                                {detail.title} · {part + 1} of {detail.chapter_count}
                            </p>
                            <h1 className="mt-2 text-3xl font-bold tracking-tight">{chapter.title}</h1>
                        </header>
                        {!!topics.length && (
                            <nav aria-label="Sub-strands" className="flex flex-wrap gap-2">
                                {topics.map((s, j) => (
                                    <button
                                        key={j}
                                        aria-pressed={j === topic}
                                        className={
                                            'min-h-11 max-w-full rounded-xl px-3 text-left text-sm font-semibold [overflow-wrap:anywhere] ' +
                                            (j === topic ? 'bg-primary text-white' : 'bg-muted')
                                        }
                                        onClick={() => {
                                            pick(j);
                                            top();
                                        }}
                                    >
                                        {part + 1}.{j + 1} {s.title}
                                    </button>
                                ))}
                            </nav>
                        )}
                        <NoteBody body={body} font={font} />
                        <StudyDownloads
                            book={detail.id}
                            owner={owner}
                            files={[...(topic === 0 ? (chapter.files ?? []) : []), ...(selected?.files ?? [])]}
                        />
                        <div className="flex flex-wrap justify-between gap-3 border-t border-border pt-5">
                            <button
                                className="btn-secondary"
                                disabled={!part && !topic}
                                onClick={() => {
                                    if (topic) {
                                        pick(topic - 1);
                                        top();
                                    } else turn(part - 1);
                                }}
                            >
                                Previous
                            </button>
                            <button
                                className="btn-primary"
                                onClick={() => {
                                    if (more) {
                                        pick(topic + 1);
                                        top();
                                    } else if (last) turn(part, true);
                                    else turn(part + 1);
                                }}
                            >
                                {more ? 'Next sub-strand' : last ? 'Finish reading' : 'Next chapter'}
                                <ArrowRight size={16} />
                            </button>
                        </div>
                    </article>
                ) : (
                    <>
                        <header
                            className="flex flex-col items-center gap-6 rounded-3xl p-6 text-center text-white sm:flex-row sm:p-8 sm:text-left"
                            style={{ background: theme.ink }}
                        >
                            <div className="w-36 shrink-0 rounded-2xl ring-1 ring-white/30">
                                <CoverArt book={detail} />
                            </div>
                            <div className="min-w-0 [overflow-wrap:anywhere]">
                                <p
                                    className="text-xs font-semibold tracking-wider uppercase"
                                    style={{ color: theme.accent }}
                                >
                                    {detail.subject} · {audienceLabel(detail)}
                                </p>
                                <h1 className="mt-2 text-3xl font-bold tracking-tight">{detail.title}</h1>
                                <p className="my-3 text-sm leading-6 text-white/90">{detail.summary}</p>
                                <button
                                    className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-5 font-semibold text-slate-950"
                                    onClick={() => turn(resume)}
                                >
                                    <BookOpen size={18} />
                                    {detail.progress?.finished
                                        ? 'Read again'
                                        : detail.progress
                                          ? 'Continue reading'
                                          : 'Start reading'}
                                </button>
                            </div>
                        </header>
                        <h2 className="text-lg font-bold">Contents · {chapterLabel(detail.chapter_count)}</h2>
                        <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
                            {detail.chapters.map((ch, i) => (
                                <button
                                    key={i}
                                    onClick={() => turn(i)}
                                    className="flex w-full items-center gap-4 p-4 text-left hover:bg-muted"
                                >
                                    <span className="text-sm font-bold tabular-nums text-primary">
                                        {String(i + 1).padStart(2, '0')}
                                    </span>
                                    <span className="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">
                                        {ch.title}
                                        {!!ch.subStrands?.length && (
                                            <span className="mt-1 block text-xs font-normal text-muted-foreground">
                                                {subCount(ch)}
                                            </span>
                                        )}
                                    </span>
                                    {detail.progress &&
                                        !detail.progress.finished &&
                                        detail.progress.chapter === i && (
                                            <span className="text-xs font-medium text-primary">Resume</span>
                                        )}
                                    <ChevronRight size={16} />
                                </button>
                            ))}
                        </div>
                    </>
                )}
            </div>
        );
    }
    const books = library?.books ?? [];
    const groups = shelves(books, filter, subject);
    const reading = books.filter((b) => b.progress && !b.progress.finished);
    const list =
        !subject && !filter && reading.length
            ? [
                  { title: 'Continue reading', books: reading },
                  ...groups.map((books) => ({ title: books[0].subject, books })),
              ]
            : groups.map((books) => ({ title: books[0].subject, books }));
    return (
        <div className="min-w-0 space-y-6 pb-10">
            <PageHeader
                title="Resources"
                icon={LibraryBig}
                eyebrow={owner ? 'Publishing' : 'Study library'}
                description={
                    owner ? 'Create study notes and choose which schools can read them.' : library?.audience
                }
                action={
                    owner &&
                    library?.catalogue && (
                        <button
                            className="btn-primary"
                            onClick={() => {
                                open(undefined);
                                edit(blankDraft());
                                top();
                            }}
                        >
                            <Plus size={16} />
                            New book
                        </button>
                    )
                }
            />
            <PublicBooksLink href={bookLibraryHref} />
            {alert}
            {notice && (
                <p className="text-sm font-semibold text-emerald-600" role="status">
                    {notice}
                </p>
            )}
            <div className="flex flex-wrap items-center gap-3">
                <div className="relative min-w-0 flex-[1_1_220px]">
                    <Search size={17} className="absolute top-3.5 left-3 text-muted-foreground" />
                    <input
                        type="search"
                        placeholder="Find notes or subjects"
                        aria-label="Search resources"
                        value={filter}
                        onChange={(e) => search(e.target.value)}
                        className="h-11 w-full rounded-xl border border-border bg-card pr-3 pl-10"
                    />
                </div>
                <select
                    aria-label="Filter subject"
                    className="h-11 max-w-full rounded-xl border border-border bg-card px-3"
                    value={subject}
                    onChange={(e) => {
                        choose(e.target.value);
                        expand(!!e.target.value);
                    }}
                >
                    <option value="">All subjects</option>
                    {subject && !books.some((b) => b.subject_id === subject) && (
                        <option value={subject}>Selected subject</option>
                    )}
                    {shelves(books, '', '').map((g) => (
                        <option key={g[0].subject_id} value={g[0].subject_id}>
                            {g[0].subject}
                        </option>
                    ))}
                </select>
                {error && (
                    <button className="btn-secondary" onClick={() => void load()}>
                        Refresh
                    </button>
                )}
            </div>
            {pending && (
                <p className="text-sm text-muted-foreground" role="status">
                    Opening library…
                </p>
            )}
            {!pending && !list.length && !error && (
                <div className="rounded-3xl border border-border bg-gradient-to-br from-primary/10 via-card to-emerald-500/10 p-10 text-center">
                    <BookOpen className="mx-auto mb-4 text-primary" size={40} />
                    <h2 className="text-xl font-bold">
                        {books.length
                            ? 'No matching notes'
                            : owner
                              ? 'Publish your first book'
                              : 'Your reading shelf'}
                    </h2>
                    <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
                        {filter
                            ? 'Try a different title or subject.'
                            : subject
                              ? 'No notes for this subject yet. Choose All subjects to browse the library.'
                              : books.length
                                ? 'Try a different title or subject.'
                                : owner
                                  ? 'Add chapters and select schools. Drafts stay private until you publish.'
                                  : 'When Skulbase shares notes for your subjects, you can read them here and pick up where you left off.'}
                    </p>
                </div>
            )}
            {list.map(({ title, books: row }, idx) => (
                <section key={idx} className="min-w-0">
                    <div className="mb-3 flex items-center justify-between gap-2">
                        <h2 className="text-lg font-bold">{title}</h2>
                        {row !== reading && (row.length > 1 || full) && (
                            <button
                                className="text-sm font-semibold text-primary"
                                onClick={() => {
                                    choose(full ? '' : row[0].subject_id);
                                    expand(!full);
                                    top();
                                }}
                            >
                                {full ? 'All subjects' : 'See all'}
                            </button>
                        )}
                    </div>
                    <div
                        className={
                            full
                                ? 'grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5'
                                : 'flex snap-x gap-4 overflow-x-auto pb-3'
                        }
                    >
                        {row.map((b) => (
                            <button
                                disabled={pending}
                                key={b.id}
                                onClick={() => visit(b)}
                                className={
                                    'group flex shrink-0 snap-start flex-col items-start text-left ' +
                                    (full ? 'min-w-0' : 'w-40 sm:w-48')
                                }
                            >
                                <CoverArt book={b} />
                                <div className="mt-3 line-clamp-2 min-h-12 w-full font-bold leading-6 [overflow-wrap:anywhere] group-hover:text-primary">
                                    {b.title}
                                </div>
                                <div className="mt-1 text-xs leading-5 text-muted-foreground">
                                    {audienceLabel(b)} · {chapterLabel(b.chapter_count)}
                                </div>
                                {owner ? (
                                    <span className="text-xs font-semibold text-primary">
                                        {b.published
                                            ? 'Published · ' +
                                              b.schools?.length +
                                              (b.schools?.length === 1 ? ' school' : ' schools')
                                            : 'Draft'}
                                    </span>
                                ) : b.progress?.finished ? (
                                    <span className="flex items-center gap-1 text-xs text-emerald-600">
                                        <CheckCircle2 size={14} />
                                        Finished
                                    </span>
                                ) : b.progress ? (
                                    <span className="text-xs font-medium text-primary">
                                        Chapter {b.progress.chapter + 1}
                                    </span>
                                ) : null}
                            </button>
                        ))}
                    </div>
                </section>
            ))}
        </div>
    );
}
