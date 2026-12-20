'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp, Check, Plus, Trash2 } from 'lucide-react';
import {
    COVERS,
    PATH_LABELS,
    draftError,
    eligibleSchools,
    moveChapter,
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
    initial,
    catalogue,
    save,
    close,
}: {
    initial: Draft;
    catalogue: Catalogue;
    save: (draft: Draft) => Promise<void>;
    close: () => void;
}) {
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
    };
    const submit = async (published: boolean) => {
        const next = { ...draft, published };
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
            await save(next);
        } catch (e) {
            warn(e instanceof Error ? e.message : 'Could not save notes.');
        } finally {
            wait(false);
        }
    };
    return (
        <fieldset disabled={busy} className="min-w-0 space-y-5">
            <div className="flex items-center justify-between gap-3">
                <h2 className="text-xl font-bold">{initial.id ? 'Edit notes' : 'New notes'}</h2>
                <button
                    className="btn-secondary"
                    onClick={() => {
                        if (draft === initial || window.confirm('Discard unsaved changes?')) close();
                    }}
                >
                    Cancel
                </button>
            </div>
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
                    <p className="text-sm text-muted-foreground">
                        Start a line with <b>## </b> for a heading or <b>&gt; </b> for a key point.
                    </p>
                    {draft.chapters.map((c, i) => {
                        const chapter = (change: Partial<typeof c>) =>
                            patch({ chapters: draft.chapters.map((v, j) => (i === j ? { ...c, ...change } : v)) });
                        return (
                            <section className={panel} key={i}>
                                <div className="flex items-center gap-1">
                                    <strong className="mr-auto">Chapter {i + 1}</strong>
                                    {([-1, 1] as const).map((by) => (
                                        <button
                                            className="rounded-xl p-2.5 hover:bg-muted disabled:opacity-30"
                                            aria-label={'Move chapter ' + (i + 1) + (by === 1 ? ' down' : ' up')}
                                            key={by}
                                            disabled={!draft.chapters[i + by]}
                                            onClick={() => patch({ chapters: moveChapter(draft.chapters, i, by) })}
                                        >
                                            {by === 1 ? <ArrowDown size={18} /> : <ArrowUp size={18} />}
                                        </button>
                                    ))}
                                    <button
                                        className="p-2.5 text-destructive disabled:opacity-30"
                                        aria-label={'Remove chapter ' + (i + 1)}
                                        disabled={draft.chapters.length === 1}
                                        onClick={() => {
                                            if (window.confirm('Remove this chapter?'))
                                                patch({ chapters: draft.chapters.filter((_, j) => i !== j) });
                                        }}
                                    >
                                        <Trash2 size={17} />
                                    </button>
                                </div>
                                <input
                                    className={input}
                                    aria-label={'Chapter ' + (i + 1) + ' title'}
                                    maxLength={140}
                                    placeholder="Chapter title"
                                    value={c.title}
                                    onChange={(e) => chapter({ title: e.target.value })}
                                />
                                <textarea
                                    className={input + ' leading-7'}
                                    rows={9}
                                    maxLength={40000}
                                    aria-label={'Chapter ' + (i + 1) + ' notes'}
                                    placeholder="Write or paste your notes here…"
                                    value={c.body}
                                    onChange={(e) => chapter({ body: e.target.value })}
                                />
                            </section>
                        );
                    })}
                    {draft.chapters.length < 60 && (
                        <button
                            className="btn-secondary"
                            onClick={() => patch({ chapters: [...draft.chapters, { title: '', body: '' }] })}
                        >
                            <Plus size={16} />
                            Add chapter
                        </button>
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
                        Learners see their subjects. Teachers see the subjects and grades they teach. School admins
                        can read all shared notes.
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
            <div className={panel}>
                {error && (
                    <p className="text-destructive" role="alert">
                        {error}
                    </p>
                )}
                <div className="flex flex-wrap justify-end gap-3">
                    <button className="btn-secondary" onClick={() => submit(false)}>
                        {initial.published ? 'Withdraw to draft' : 'Save draft'}
                    </button>
                    <button className="btn-primary" onClick={() => submit(true)}>
                        {busy ? 'Saving…' : initial.published ? 'Update published notes' : 'Publish notes'}
                    </button>
                </div>
            </div>
        </fieldset>
    );
}
