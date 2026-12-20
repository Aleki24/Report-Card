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
    moveChapter,
    type Catalogue,
    type Cover,
    type Draft,
    type Pathway,
} from '@shared/study-resources';

export function ResourceEditor({
    initial,
    catalogue,
    save,
    close,
}: {
    initial: Draft;
    catalogue: Catalogue;
    save: (next: Draft) => Promise<void>;
    close: () => void;
}) {
    const styles = useStyles();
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
    };
    async function cancel() {
        if (
            !busy &&
            (draft === initial ||
                (await askConfirm('Discard changes?', 'Your unsaved edits will be lost.', 'Discard')))
        )
            close();
    }
    async function submit(published: boolean) {
        if (busy) return;
        const next = { ...draft, published };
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
            await save(next);
        } catch (e) {
            warn(errorMessage(e, 'Could not save notes.'));
        } finally {
            wait(false);
        }
    }
    return (
        <Modal visible animationType="slide" onRequestClose={cancel}>
            <Screen>
                <View style={styles.titleRow}>
                    <Text accessibilityRole="header" style={styles.heading}>
                        {initial.id ? 'Edit notes' : 'New notes'}
                    </Text>
                    <Button variant="secondary" size="sm" label="Cancel" onPress={cancel} disabled={busy} />
                </View>
                <View pointerEvents={busy ? 'none' : 'auto'} style={styles.stack}>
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
                                        ...Object.entries(PATH_LABELS).map(([value, label]) => ({ value, label })),
                                    ]}
                                    onChange={(v) => patch({ pathway: v === 'all' ? null : (v as Pathway) })}
                                />
                            )}
                            <Text style={styles.hint}>
                                Learners see their subjects. Teachers see the subjects and grades they teach.
                                School admins can read all shared notes.
                            </Text>
                            <Text style={styles.heading}>Schools · {draft.schools.length} selected</Text>
                            <SearchField value={filter} onChangeText={search} placeholder="Find a school" />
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
                    <Text style={styles.hint}>
                        Start a line with ## and a space for a heading or &gt; and a space for a key point.
                    </Text>
                    {draft.chapters.map((chapter, i) => {
                        const update = (change: Partial<typeof chapter>) =>
                            patch({
                                chapters: draft.chapters.map((c, j) => (i === j ? { ...chapter, ...change } : c)),
                            });
                        async function remove() {
                            if (
                                await askConfirm(
                                    'Remove chapter ' + (i + 1) + '?',
                                    'This also removes its text.',
                                    'Remove',
                                )
                            )
                                patch({ chapters: draft.chapters.filter((_, j) => i !== j) });
                        }
                        return (
                            <Card key={i}>
                                <View style={styles.stack}>
                                    <Text style={styles.heading}>Chapter {i + 1}</Text>
                                    <TextField
                                        label="Chapter title"
                                        value={chapter.title}
                                        onChangeText={(title) => update({ title })}
                                    />
                                    <TextField
                                        multiline
                                        label="Notes"
                                        value={chapter.body}
                                        onChangeText={(body) => update({ body })}
                                        placeholder="Write or paste your notes here…"
                                    />
                                    {draft.chapters.length > 1 && (
                                        <>
                                            <ButtonRow>
                                                <Button
                                                    size="sm"
                                                    variant="secondary"
                                                    label="Move up"
                                                    disabled={!i}
                                                    onPress={() =>
                                                        patch({ chapters: moveChapter(draft.chapters, i, -1) })
                                                    }
                                                />
                                                <Button
                                                    size="sm"
                                                    variant="secondary"
                                                    label="Move down"
                                                    disabled={!draft.chapters[i + 1]}
                                                    onPress={() =>
                                                        patch({ chapters: moveChapter(draft.chapters, i, 1) })
                                                    }
                                                />
                                            </ButtonRow>
                                            <Button
                                                size="sm"
                                                variant="ghost"
                                                label="Remove chapter"
                                                onPress={remove}
                                            />
                                        </>
                                    )}
                                </View>
                            </Card>
                        );
                    })}
                    {draft.chapters.length < 60 && (
                        <Button
                            variant="secondary"
                            icon={Plus}
                            label="Add chapter"
                            onPress={() => patch({ chapters: [...draft.chapters, { title: '', body: '' }] })}
                        />
                    )}
                    {!!error && <ErrorBanner message={error} />}
                    <Button
                        label={initial.published ? 'Update published notes' : 'Publish notes'}
                        onPress={() => submit(true)}
                        loading={busy}
                    />
                    <Button
                        label={initial.published ? 'Withdraw to draft' : 'Save draft'}
                        variant="secondary"
                        onPress={() => submit(false)}
                        disabled={busy}
                    />
                </View>
            </Screen>
        </Modal>
    );
}
const useStyles = makeStyles((colors) => ({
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
