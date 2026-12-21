import { NoteComposer } from './NoteBody';
import React, { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { Check, Plus } from 'lucide-react-native';
import { askConfirm } from '@/lib/confirm';
import { errorMessage } from '@/lib/format';
import { fonts, makeStyles } from '@/lib/theme';
import { Button, ButtonRow, Card, ChipSelect, ErrorBanner, Screen, SearchField, TextField } from '@/components/ui';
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
} from '@shared/study-resources';

export function ResourceEditor({
    initial: original,
    catalogue,
    save,
    close,
}: {
    initial: Draft;
    catalogue: Catalogue;
    save: (next: Draft) => Promise<string>;
    close: () => void;
}) {
    const styles = useStyles();
    const [initial, setSaved] = useState(original);
    const [details, showDetails] = useState(!original.id);
    const [index, choose] = useState(0);
    const [sub, focus] = useState<number | null>(null);
    const [names, typeNames] = useState<string | null>(null);
    const [notice, notify] = useState('');
    const [draft, setDraft] = useState(initial);
    const [filter, search] = useState('');
    const [busy, wait] = useState(false);
    const [error, warn] = useState('');
    const grade = catalogue.grades.find((g) => g.id === draft.grade_id);
    const available = eligibleSchools(catalogue, draft).filter((s) =>
        (s.name + ' ' + s.id.slice(-6)).toLowerCase().includes(filter.trim().toLowerCase()),
    );
    const patch = (update: Partial<Draft>) => {
        setDraft({ ...draft, ...update });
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

    async function cancel() {
        if (
            !busy &&
            (!dirty || (await askConfirm('Discard changes?', 'Your unsaved edits will be lost.', 'Discard')))
        )
            close();
    }
    async function submit(published: boolean) {
        if (busy) return;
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
            initial.published &&
            !published &&
            !(await askConfirm(
                'Withdraw notes?',
                'Readers will lose access. A private draft will remain.',
                'Withdraw',
            ))
        )
            return;
        wait(true);
        try {
            const id = await save(next);
            const saved = { ...next, id, revision: (next.revision ?? 0) + 1 };
            setSaved(saved);
            setDraft(saved);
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
        } catch (e) {
            warn(errorMessage(e, 'Could not save notes.'));
        } finally {
            wait(false);
        }
    }
    return (
        <Modal visible animationType="slide" onRequestClose={cancel}>
            <Screen key={initial.id ?? 'new'}>
                <View style={styles.titleRow}>
                    <Button variant="secondary" size="sm" label="Resources" onPress={cancel} disabled={busy} />
                    {initial.id && (
                        <Button
                            variant="secondary"
                            size="sm"
                            label={details ? 'Chapters' : 'Book details'}
                            onPress={() => showDetails(!details)}
                            disabled={busy}
                        />
                    )}
                </View>
                <View pointerEvents={busy ? 'none' : 'auto'} style={styles.stack}>
                    {initial.id ? (
                        <View style={[styles.banner, { backgroundColor: COVERS[draft.cover].ink }]}>
                            <Text style={styles.white}>
                                {initial.published ? 'Published' : 'Private draft'} ·{' '}
                                {chapterLabel(draft.chapters.length)}
                            </Text>
                            <Text accessibilityRole="header" style={styles.bookName}>
                                {draft.title || 'Untitled book'}
                            </Text>
                            <Text style={styles.white}>{summary}</Text>
                        </View>
                    ) : (
                        <>
                            <Text accessibilityRole="header" style={styles.heading}>
                                New book
                            </Text>
                            <Text style={styles.hint}>
                                Name the first chapter to create a private book. Add the notes inside.
                            </Text>
                        </>
                    )}
                    {!!notice && (
                        <Text accessibilityLiveRegion="polite" style={styles.accent}>
                            {notice}
                        </Text>
                    )}
                    {details ? (
                        <>
                            {' '}
                            <Card>
                                <View style={styles.stack}>
                                    <TextField
                                        label="Book title"
                                        value={draft.title}
                                        onChangeText={(title) => patch({ title })}
                                        placeholder="e.g. Introduction to genetics"
                                    />
                                    <TextField
                                        multiline
                                        label="Introduction"
                                        value={draft.summary}
                                        onChangeText={(summary) => patch({ summary })}
                                        placeholder="What will learners understand by the end?"
                                    />
                                    {!initial.id && (
                                        <TextField
                                            label="First chapter or strand"
                                            value={room.chapter.title}
                                            onChangeText={(title) => room.write({ title })}
                                            placeholder="e.g. Cell structure"
                                        />
                                    )}
                                    <Text style={styles.heading}>Book cover</Text>
                                    <View style={styles.swatches}>
                                        {Object.entries(COVERS).map(([key, theme]) => (
                                            <Pressable
                                                accessibilityRole="button"
                                                accessibilityState={{ selected: draft.cover === key }}
                                                key={key}
                                                onPress={() => patch({ cover: key as Cover })}
                                                style={[styles.swatch, { backgroundColor: theme.ink }]}
                                            >
                                                {draft.cover === key && <Check size={16} color="white" />}
                                                <Text style={styles.white}>{theme.name}</Text>
                                            </Pressable>
                                        ))}
                                    </View>
                                </View>
                            </Card>
                            <Card>
                                <View style={styles.stack}>
                                    <Text style={styles.heading}>Who can read this?</Text>
                                    <ChipSelect
                                        label="Grade"
                                        layout="picker"
                                        value={draft.grade_id || null}
                                        options={catalogue.grades.map((g) => ({ value: g.id, label: g.name }))}
                                        onChange={(grade_id) =>
                                            patch({ grade_id, subject_id: '', pathway: null, schools: [] })
                                        }
                                    />
                                    {grade && (
                                        <ChipSelect
                                            label="Subject"
                                            layout="picker"
                                            value={draft.subject_id || null}
                                            options={catalogue.subjects
                                                .filter((s) => grade.subjects.includes(s.id))
                                                .map((s) => ({ value: s.id, label: s.name + ' · ' + s.code }))}
                                            onChange={(subject_id) => patch({ subject_id, schools: [] })}
                                        />
                                    )}
                                    {grade?.senior && (
                                        <ChipSelect
                                            label="Pathway"
                                            layout="picker"
                                            value={draft.pathway ?? 'all'}
                                            options={[
                                                { value: 'all', label: 'All pathways taking this subject' },
                                                ...Object.entries(PATH_LABELS).map(([value, label]) => ({
                                                    value,
                                                    label,
                                                })),
                                            ]}
                                            onChange={(v) =>
                                                patch({ pathway: v === 'all' ? null : (v as Pathway) })
                                            }
                                        />
                                    )}
                                    <Text style={styles.hint}>
                                        Learners see their subjects. Teachers see the subjects and grades they
                                        teach. School admins can read all shared notes.
                                    </Text>
                                    <Text style={styles.heading}>Schools · {draft.schools.length} selected</Text>
                                    <SearchField
                                        value={filter}
                                        onChangeText={search}
                                        placeholder="Find a school"
                                    />
                                    {available.map((s) => {
                                        const checked = draft.schools.includes(s.id);
                                        return (
                                            <Pressable
                                                key={s.id}
                                                accessibilityRole="checkbox"
                                                accessibilityState={{ checked }}
                                                style={[styles.school, checked && styles.selected]}
                                                onPress={() =>
                                                    patch({
                                                        schools: checked
                                                            ? draft.schools.filter((id) => id !== s.id)
                                                            : [...draft.schools, s.id],
                                                    })
                                                }
                                            >
                                                <Text style={styles.schoolName}>
                                                    {s.name} · {s.id.slice(-6)}
                                                </Text>
                                                {checked && <Check size={18} color={styles.hint.color} />}
                                            </Pressable>
                                        );
                                    })}
                                    {!available.length && (
                                        <Text style={styles.hint}>
                                            {draft.subject_id
                                                ? 'No matching schools offer this grade and subject.'
                                                : 'Choose a grade and subject to see eligible schools.'}
                                        </Text>
                                    )}
                                    {!!draft.schools.length && (
                                        <Button
                                            size="sm"
                                            variant="ghost"
                                            label="Clear school selection"
                                            onPress={() => patch({ schools: [] })}
                                        />
                                    )}
                                </View>
                            </Card>
                        </>
                    ) : (
                        <>
                            <Card>
                                <View style={styles.stack}>
                                    <Text style={styles.heading}>Chapters & strands</Text>
                                    <View pointerEvents={pendingNames ? 'none' : 'auto'} style={styles.stack}>
                                        <ChipSelect
                                            label="Chapter"
                                            layout="picker"
                                            value={String(index)}
                                            options={draft.chapters.map((c, i) => ({
                                                value: String(i),
                                                label: i + 1 + '. ' + (c.title || 'New chapter'),
                                            }))}
                                            onChange={(i) => select(Number(i))}
                                        />
                                        {room.items.length > 0 && (
                                            <ChipSelect
                                                label={subCount(room.chapter)}
                                                layout="picker"
                                                value={sub === null ? 'intro' : String(sub)}
                                                options={[
                                                    { value: 'intro', label: 'Chapter introduction' },
                                                    ...room.items.map((s, j) => ({
                                                        value: String(j),
                                                        label:
                                                            index +
                                                            1 +
                                                            '.' +
                                                            (j + 1) +
                                                            ' ' +
                                                            s.title +
                                                            (!s.body.trim() ? ' · Empty' : ''),
                                                    })),
                                                ]}
                                                onChange={(j) => select(index, j === 'intro' ? null : Number(j))}
                                            />
                                        )}
                                        <ButtonRow>
                                            {draft.chapters.length < 60 && (
                                                <Button
                                                    size="sm"
                                                    variant="secondary"
                                                    icon={Plus}
                                                    label="Add chapter"
                                                    onPress={room.addChapter}
                                                    disabled={pendingNames}
                                                />
                                            )}
                                            {catalogue.supportsSubStrands &&
                                                room.items.length < 60 &&
                                                names === null && (
                                                    <Button
                                                        size="sm"
                                                        variant="secondary"
                                                        icon={Plus}
                                                        label="Add sub-strands"
                                                        onPress={() => typeNames('')}
                                                    />
                                                )}
                                        </ButtonRow>
                                    </View>
                                    {names !== null && (
                                        <>
                                            <TextField
                                                label={
                                                    'Sub-strands in ' +
                                                    (room.chapter.title || 'this chapter') +
                                                    ' · one per line'
                                                }
                                                multiline
                                                value={names}
                                                onChangeText={typeNames}
                                                placeholder={'Cell membrane\nCytoplasm\nNucleus'}
                                            />
                                            <ButtonRow>
                                                <Button size="sm" label="Add to chapter" onPress={populate} />
                                                <Button
                                                    size="sm"
                                                    label="Cancel"
                                                    variant="ghost"
                                                    onPress={() => {
                                                        typeNames(null);
                                                        warn('');
                                                    }}
                                                />
                                            </ButtonRow>
                                        </>
                                    )}
                                </View>
                            </Card>
                            <Card>
                                <View style={styles.stack}>
                                    <Text style={styles.heading}>
                                        {sub === null ? 'Chapter' : 'Sub-strand'} {topicNumber}
                                    </Text>
                                    <TextField
                                        label={sub === null ? 'Chapter or strand title' : 'Sub-strand title'}
                                        value={room.active.title}
                                        onChangeText={(title) => room.write({ title })}
                                    />
                                    <NoteComposer
                                        key={topicNumber}
                                        item={room.active}
                                        book={initial.id!}
                                        write={room.write}
                                        wait={wait}
                                        warn={warn}
                                        label={
                                            sub === null && room.items.length
                                                ? 'Chapter introduction (optional)'
                                                : 'Notes'
                                        }
                                    />
                                    {room.canRemove && (
                                        <>
                                            {(room.canMoveUp || room.canMoveDown) && (
                                                <ButtonRow>
                                                    <Button
                                                        size="sm"
                                                        variant="secondary"
                                                        label="Move up"
                                                        disabled={pendingNames || !room.canMoveUp}
                                                        onPress={() => room.move(-1)}
                                                    />
                                                    <Button
                                                        size="sm"
                                                        variant="secondary"
                                                        label="Move down"
                                                        disabled={pendingNames || !room.canMoveDown}
                                                        onPress={() => room.move(1)}
                                                    />
                                                </ButtonRow>
                                            )}
                                            <Button
                                                size="sm"
                                                variant="ghost"
                                                label={'Remove ' + room.name}
                                                disabled={pendingNames}
                                                onPress={async () => {
                                                    if (
                                                        await askConfirm(
                                                            'Remove ' + room.name + '?',
                                                            'This also removes all its notes.',
                                                            'Remove',
                                                        )
                                                    )
                                                        room.remove();
                                                }}
                                            />
                                        </>
                                    )}
                                </View>
                            </Card>
                        </>
                    )}
                    {!!error && <ErrorBanner message={error} />}
                    {dirty && <Text style={styles.hint}>Unsaved changes</Text>}
                    <Button
                        label={
                            !initial.id
                                ? 'Create book'
                                : initial.published
                                  ? 'Update published notes'
                                  : 'Publish notes'
                        }
                        onPress={() => submit(!!initial.id)}
                        loading={busy}
                    />
                    {initial.id && (
                        <Button
                            label={initial.published ? 'Withdraw to draft' : 'Save draft'}
                            variant="secondary"
                            onPress={() => submit(false)}
                            disabled={busy}
                        />
                    )}
                </View>
            </Screen>
        </Modal>
    );
}
const useStyles = makeStyles((colors) => ({
    banner: { borderRadius: 18, padding: 18, gap: 6 },
    bookName: { fontFamily: fonts.bold, fontSize: 23, color: 'white' },
    accent: { fontFamily: fonts.semibold, color: colors.primary },
    titleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        marginBottom: 16,
    },
    stack: { gap: 14 },
    heading: { fontFamily: fonts.bold, color: colors.foreground, fontSize: 17 },
    hint: { fontFamily: fonts.regular, color: colors.muted, fontSize: 14, lineHeight: 22 },
    swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    swatch: {
        minHeight: 44,
        minWidth: '44%',
        flexGrow: 1,
        paddingHorizontal: 8,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        borderRadius: 12,
    },
    white: { color: 'white', fontFamily: fonts.semibold },
    school: {
        padding: 12,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 12,
    },
    selected: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
    schoolName: { flex: 1, color: colors.foreground, fontFamily: fonts.semibold },
}));
