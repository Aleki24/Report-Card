'use client';

import { NoteComposer } from './NoteBody';
import { useState } from 'react';
import { ArrowDown, ArrowUp, Check, Plus, Trash2 } from 'lucide-react';
import {
    COVERS,
    PATH_LABELS,
    draftError,
    eligibleSchools,
    bookWorkspace,
    chapterLabel,
    subCount,
    type Catalogue,
    type Cover,
    type Draft,
    type Pathway,
} from '@/lib/study-resources';

const input =
    'w-full min-h-11 rounded-xl border border-border bg-background px-3 py-2 text-base font-normal text-foreground outline-none focus:ring-2 focus:ring-primary/50';
const label = 'grid min-w-0 gap-1.5 text-sm font-semibold';
const panel = 'rounded-2xl border border-border bg-card p-4 shadow-xs md:p-6 space-y-4';
export function ResourceEditor({
    initial: original,
    catalogue,
    save,
    close,
}: {
    initial: Draft;
    catalogue: Catalogue;
    save: (draft: Draft) => Promise<string>;
    close: () => void;
}) {
    const [initial, setSaved] = useState(original);
    const [details, showDetails] = useState(!original.id);
    const [index, choose] = useState(0);
    const [sub, focus] = useState<number | null>(null);
    const [names, typeNames] = useState<string | null>(null);
    const [notice, notify] = useState('');
    const [draft, set] = useState(initial);
    const [filter, search] = useState('');
    const [busy, wait] = useState(false);
    const [error, warn] = useState('');
    const grade = catalogue.grades.find((g) => g.id === draft.grade_id);
    const schools = eligibleSchools(catalogue, draft);
    const available = schools.filter((s) =>
        (s.name + ' ' + s.id.slice(-6)).toLowerCase().includes(filter.trim().toLowerCase()),
    );
    const patch = (change: Partial<Draft>) => {
        set({ ...draft, ...change });
        warn('');
        notify('');
    };
    function select(i: number, topic: number | null = null) {
        choose(i);
        focus(topic);
        typeNames(null);
    }
    const room = bookWorkspace(draft.chapters, index, sub, (chapters) => patch({ chapters }), select);
    const pendingNames = !!names?.trim();
    function populate() {
        try {
            room.addTopics(names ?? '');
        } catch (e) {
            warn(e instanceof Error ? e.message : 'Check the sub-strand names.');
        }
    }
    const topicNumber = String(index + 1) + (sub === null ? '' : '.' + (sub + 1));
    const summary = [
        grade?.name,
        catalogue.subjects.find((s) => s.id === draft.subject_id)?.name,
        draft.pathway && PATH_LABELS[draft.pathway],
        draft.schools.length + (draft.schools.length === 1 ? ' school' : ' schools'),
    ]
        .filter(Boolean)
        .join(' · ');
    const dirty = draft !== initial || pendingNames;

    const submit = async (published: boolean) => {
        if (pendingNames) {
            warn('Add the sub-strands you entered or cancel the list first.');
            return;
        }
        const next = {
            ...draft,
            published,
            chapters: draft.chapters.map((c) => ({ ...c, subStrands: c.subStrands ?? [] })),
        };
        const issue = draftError(next, catalogue);
        if (issue) {
            warn(issue);
            return;
        }
        if (
            busy ||
            (initial.published &&
                !published &&
                !window.confirm('Withdraw these notes from all readers and keep a draft?'))
        )
            return;
        wait(true);
        try {
            const id = await save(next);
            const saved = { ...next, id, revision: (next.revision ?? 0) + 1 };
            setSaved(saved);
            set(saved);
            showDetails(false);
            typeNames(null);
            warn('');
            notify(
                published
                    ? 'Published to the selected schools.'
                    : initial.id
                      ? 'Private draft saved.'
                      : 'Book created. Add notes or sub-strands below.',
            );
            window.scrollTo({ top: 0 });
        } catch (e) {
            warn(e instanceof Error ? e.message : 'Could not save notes.');
        } finally {
            wait(false);
        }
    };
    return (
        <fieldset disabled={busy} className="min-w-0 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                    className="btn-secondary"
                    onClick={() => {
                        if (!dirty || window.confirm('Discard unsaved changes?')) close();
                    }}
                >
                    ← Resources
                </button>
                {initial.id && (
                    <button
                        className="btn-secondary"
                        aria-expanded={details}
                        onClick={() => showDetails(!details)}
                    >
                        {details ? 'Back to chapters' : 'Book details & schools'}
                    </button>
                )}
            </div>
            {initial.id ? (
                <header
                    style={{
                        background:
                            'linear-gradient(115deg,' +
                            COVERS[draft.cover].ink +
                            ' 30%, ' +
                            COVERS[draft.cover].accent +
                            ' 200%)',
                    }}
                    className="rounded-2xl p-5 text-white md:p-7"
                >
                    <p className="text-xs font-semibold uppercase tracking-widest">
                        {initial.published ? 'Published' : 'Private draft'} · {chapterLabel(draft.chapters.length)}
                    </p>
                    <h2 className="my-1 text-2xl font-bold [overflow-wrap:anywhere]">
                        {draft.title || 'Untitled book'}
                    </h2>
                    <p className="text-sm">{summary}</p>
                </header>
            ) : (
                <div>
                    <h2 className="text-xl font-bold">New book</h2>
                    <p className="text-sm text-muted-foreground">
                        Name the first chapter to create a private book. Add the notes inside.
                    </p>
                </div>
            )}
            {notice && (
                <p role="status" className="text-sm font-semibold text-primary">
                    {notice}
                </p>
            )}
            {details ? (
                <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(300px,1fr)]">
                    <div className="min-w-0 space-y-4">
                        <section className={panel}>
                            <label className={label}>
                                Book title
                                <input
                                    className={input}
                                    placeholder="e.g. Introduction to genetics"
                                    maxLength={140}
                                    value={draft.title}
                                    onChange={(e) => patch({ title: e.target.value })}
                                />
                            </label>
                            <label className={label}>
                                Introduction
                                <textarea
                                    className={input}
                                    rows={3}
                                    placeholder="What will learners understand by the end?"
                                    maxLength={600}
                                    value={draft.summary}
                                    onChange={(e) => patch({ summary: e.target.value })}
                                />
                            </label>
                            <div className="flex flex-wrap gap-2">
                                {Object.entries(COVERS).map(([key, theme]) => (
                                    <button
                                        key={key}
                                        aria-pressed={draft.cover === key}
                                        style={{ background: theme.ink }}
                                        className="flex min-h-11 items-center gap-1 rounded-xl px-3 text-sm font-semibold text-white"
                                        onClick={() => patch({ cover: key as Cover })}
                                    >
                                        {draft.cover === key && <Check size={16} />}
                                        {theme.name}
                                    </button>
                                ))}
                            </div>
                        </section>
                        {!initial.id && (
                            <label className={label}>
                                First chapter or strand
                                <input
                                    className={input}
                                    maxLength={140}
                                    value={room.chapter.title}
                                    onChange={(e) => room.write({ title: e.target.value })}
                                    placeholder="e.g. Cell structure"
                                />
                            </label>
                        )}
                    </div>
                    <section className={panel}>
                        <h3 className="font-bold">Who can read this?</h3>
                        <label className={label}>
                            Grade
                            <select
                                className={input}
                                value={draft.grade_id}
                                onChange={(e) =>
                                    patch({ grade_id: e.target.value, subject_id: '', pathway: null, schools: [] })
                                }
                            >
                                <option value="">Choose grade</option>
                                {catalogue.grades.map((g) => (
                                    <option key={g.id} value={g.id}>
                                        {g.name}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label className={label}>
                            Subject
                            <select
                                className={input}
                                disabled={!grade}
                                value={draft.subject_id}
                                onChange={(e) => patch({ subject_id: e.target.value, schools: [] })}
                            >
                                <option value="">Choose subject</option>
                                {catalogue.subjects
                                    .filter((s) => grade?.subjects.includes(s.id))
                                    .map((s) => (
                                        <option key={s.id} value={s.id}>
                                            {s.name} · {s.code}
                                        </option>
                                    ))}
                            </select>
                        </label>
                        {grade?.senior && (
                            <label className={label}>
                                Pathway
                                <select
                                    className={input}
                                    value={draft.pathway ?? ''}
                                    onChange={(e) => patch({ pathway: (e.target.value as Pathway) || null })}
                                >
                                    <option value="">All pathways taking this subject</option>
                                    {Object.entries(PATH_LABELS).map(([k, v]) => (
                                        <option key={k} value={k}>
                                            {v}
                                        </option>
                                    ))}
                                </select>
                            </label>
                        )}
                        <p className="text-sm text-muted-foreground">
                            Learners see their subjects. Teachers see the subjects and grades they teach. School
                            admins can read all shared notes.
                        </p>
                        <label className={label}>
                            Schools · {draft.schools.length} selected
                            <input
                                placeholder="Find a school"
                                value={filter}
                                className={input}
                                onChange={(e) => search(e.target.value)}
                            />
                        </label>
                        <div className="max-h-64 overflow-auto divide-y divide-border">
                            {available.map((s) => (
                                <label className="flex cursor-pointer items-center gap-3 py-3 text-sm" key={s.id}>
                                    <input
                                        type="checkbox"
                                        className="size-4 shrink-0 accent-primary"
                                        checked={draft.schools.includes(s.id)}
                                        onChange={(e) =>
                                            patch({
                                                schools: e.target.checked
                                                    ? [...draft.schools, s.id]
                                                    : draft.schools.filter((id) => id !== s.id),
                                            })
                                        }
                                    />
                                    {s.name} · {s.id.slice(-6)}
                                </label>
                            ))}
                            {!available.length && (
                                <p className="py-3 text-sm text-muted-foreground">
                                    {!draft.subject_id
                                        ? 'Choose a grade and subject to see eligible schools.'
                                        : 'No matching schools offer this grade and subject.'}
                                </p>
                            )}
                        </div>
                        {draft.schools.length > 0 && (
                            <button
                                className="text-sm font-semibold text-primary"
                                onClick={() => patch({ schools: [] })}
                            >
                                Clear school selection
                            </button>
                        )}
                    </section>
                </div>
            ) : (
                <div className="grid items-start gap-5 lg:grid-cols-[minmax(250px,1fr)_minmax(0,2fr)]">
                    <section className={panel}>
                        <h3 className="text-lg font-bold">Chapters & strands</h3>
                        <div className="max-h-96 space-y-1 overflow-y-auto">
                            {draft.chapters.map((c, i) => (
                                <div key={i}>
                                    <button
                                        disabled={pendingNames}
                                        className={
                                            'w-full rounded-xl p-3 text-left [overflow-wrap:anywhere] ' +
                                            (index === i ? 'bg-primary/10 text-primary' : 'hover:bg-muted')
                                        }
                                        aria-pressed={index === i && sub === null}
                                        onClick={() => select(i)}
                                    >
                                        <span className="block font-semibold">
                                            {i + 1}. {c.title || 'New chapter'}
                                        </span>
                                        <span className="text-xs text-muted-foreground">{subCount(c)}</span>
                                    </button>
                                    {index === i &&
                                        room.items.map((s, j) => (
                                            <button
                                                key={j}
                                                disabled={pendingNames}
                                                aria-pressed={j === sub}
                                                className={
                                                    'block min-h-11 w-full rounded-xl py-2 pl-6 pr-2 text-left text-sm [overflow-wrap:anywhere] ' +
                                                    (sub === j
                                                        ? 'bg-primary text-white font-semibold'
                                                        : 'hover:bg-muted')
                                                }
                                                onClick={() => select(i, j)}
                                            >
                                                {i + 1}.{j + 1} {s.title} {!s.body.trim() && ' · Empty'}
                                            </button>
                                        ))}
                                </div>
                            ))}
                        </div>
                        {draft.chapters.length < 60 && (
                            <button
                                disabled={pendingNames}
                                className="btn-secondary w-full"
                                onClick={room.addChapter}
                            >
                                <Plus size={16} />
                                Add chapter
                            </button>
                        )}
                    </section>
                    <section className={panel}>
                        <div className="flex items-center gap-1">
                            <h3 className="mr-auto font-bold">
                                {sub === null ? 'Chapter' : 'Sub-strand'} {topicNumber}
                            </h3>
                            {([-1, 1] as const).map((by) => (
                                <button
                                    key={by}
                                    className="rounded-xl p-2.5 hover:bg-muted disabled:opacity-30"
                                    aria-label={'Move ' + room.name + (by === 1 ? ' down' : ' up')}
                                    disabled={pendingNames || !(by === 1 ? room.canMoveDown : room.canMoveUp)}
                                    onClick={() => room.move(by)}
                                >
                                    {by === 1 ? <ArrowDown size={18} /> : <ArrowUp size={18} />}
                                </button>
                            ))}
                            <button
                                aria-label={'Remove ' + room.name}
                                className="p-2.5 text-destructive disabled:opacity-30"
                                disabled={pendingNames || !room.canRemove}
                                onClick={() => {
                                    if (window.confirm('Remove this ' + room.name + ' and all its notes?'))
                                        room.remove();
                                }}
                            >
                                <Trash2 size={18} />
                            </button>
                        </div>
                        <label className={label}>
                            {sub === null ? 'Chapter or strand title' : 'Sub-strand title'}
                            <input
                                className={input}
                                maxLength={140}
                                value={room.active.title}
                                onChange={(e) => room.write({ title: e.target.value })}
                            />
                        </label>
                        {catalogue.supportsSubStrands &&
                            room.items.length < 60 &&
                            (names === null ? (
                                <button
                                    className="text-sm font-semibold text-primary"
                                    onClick={() => typeNames('')}
                                >
                                    + Add sub-strands
                                </button>
                            ) : (
                                <div className="space-y-3 rounded-xl bg-muted p-3">
                                    <label className={label}>
                                        Sub-strands in {room.chapter.title || 'this chapter'} · one per line
                                        <textarea
                                            autoFocus
                                            rows={3}
                                            className={input}
                                            placeholder={'Cell membrane\nCytoplasm\nNucleus'}
                                            value={names}
                                            onChange={(e) => typeNames(e.target.value)}
                                        />
                                    </label>
                                    <div className="flex flex-wrap gap-2">
                                        <button className="btn-primary" onClick={populate}>
                                            Add to chapter
                                        </button>
                                        <button
                                            className="btn-secondary"
                                            onClick={() => {
                                                typeNames(null);
                                                warn('');
                                            }}
                                        >
                                            Cancel
                                        </button>
                                    </div>
                                </div>
                            ))}
                        <NoteComposer
                            key={topicNumber}
                            item={room.active}
                            book={initial.id!}
                            write={room.write}
                            wait={wait}
                            warn={warn}
                            label={sub === null && room.items.length ? 'Chapter introduction (optional)' : 'Notes'}
                        />
                    </section>
                </div>
            )}
            <div className={panel}>
                {error && (
                    <p className="text-destructive" role="alert">
                        {error}
                    </p>
                )}
                <div className="flex flex-wrap items-center justify-end gap-3">
                    {dirty && <span className="mr-auto text-sm text-muted-foreground">Unsaved changes</span>}
                    {initial.id && (
                        <button className="btn-secondary" onClick={() => submit(false)}>
                            {initial.published ? 'Withdraw to draft' : 'Save draft'}
                        </button>
                    )}
                    <button className="btn-primary" onClick={() => submit(!!initial.id)}>
                        {busy
                            ? 'Saving…'
                            : !initial.id
                              ? 'Create book'
                              : initial.published
                                ? 'Update published notes'
                                : 'Publish notes'}
                    </button>
                </div>
            </div>
        </fieldset>
    );
}
