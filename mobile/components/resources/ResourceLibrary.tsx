import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { BookOpen, LibraryBig, Plus } from 'lucide-react-native';
import { useApi } from '@/lib/api';
import { useApiQuery } from '@/lib/useApiQuery';
import { errorMessage } from '@/lib/format';
import { fonts, makeStyles } from '@/lib/theme';
import { Button, EmptyState, ErrorBanner, LoadingView, Notice, ScreenHeader, SearchField } from '@/components/ui';
import {
    audienceLabel,
    blankDraft,
    chapterLabel,
    editDraft,
    libraryUrl,
    shelves,
    type Book,
    type Detail,
    type Draft,
    type Library,
    type Progress,
} from '@shared/study-resources';
import { CoverArt, ResourceReader } from './ResourceReader';
import { ResourceEditor } from './ResourceEditor';

export function ResourceLibrary({
    owner = false,
    initialSubject = '',
}: {
    owner?: boolean;
    initialSubject?: string;
}) {
    const styles = useStyles();
    const url = libraryUrl(owner);
    const api = useApi();
    const query = useApiQuery<Library>(url, { private: true });
    const [detail, open] = useState<Detail>();
    const [draft, edit] = useState<Draft>();
    const [filter, search] = useState('');
    const [subject, choose] = useState(initialSubject);
    const [pending, wait] = useState(false);
    const [error, warn] = useState('');
    const [notice, notify] = useState('');
    const queue = useRef(Promise.resolve());

    async function visit(book: Book) {
        if (pending) return;
        wait(true);
        warn('');
        notify('');
        try {
            await queue.current;
            const result = await api.get<{ data: Detail }>(url + '?id=' + book.id + '&outline=1');
            open(result.data);
        } catch (e) {
            warn(errorMessage(e, 'Could not open these notes.'));
        } finally {
            wait(false);
        }
    }
    function saveProgress(progress: Progress) {
        if (!detail || owner) return;
        const { id, revision } = detail;
        open({ ...detail, progress });
        warn('');
        queue.current = queue.current
            .then(async () => {
                await api.post(url, { id, revision, ...progress });
            })
            .catch(() => warn('Your place could not be saved. Reopen these notes to check for updates.'));
    }
    function close() {
        open(undefined);
        if (!owner) void queue.current.then(query.refresh);
    }
    async function save(next: Draft) {
        const result = await api.post<{ data: { id: string } }>(url, next);
        choose('');
        search('');
        warn('');
        notify(next.published ? 'Published to the selected schools.' : 'Saved as a private draft.');
        return result.data.id;
    }
    const books = query.data?.books ?? [];
    const groups = shelves(books, filter, subject);
    const reading = books.filter((b) => b.progress && !b.progress.finished);
    const rows = groups.map((items) => ({ title: items[0].subject, items }));
    if (!filter && !subject && reading.length) rows.unshift({ title: 'Continue reading', items: reading });
    function tile(book: Book) {
        return (
            <Pressable
                accessibilityRole="button"
                key={book.id}
                disabled={pending}
                onPress={() => visit(book)}
                style={subject ? styles.gridBook : styles.shelfBook}
            >
                <CoverArt book={book} />
                <Text numberOfLines={2} style={styles.title}>
                    {book.title}
                </Text>
                <Text style={styles.sub}>
                    {audienceLabel(book)} · {chapterLabel(book.chapter_count)}
                </Text>
                {owner ? (
                    <Text style={styles.status}>
                        {book.published
                            ? 'Published · ' +
                              book.schools?.length +
                              ' school' +
                              (book.schools?.length === 1 ? '' : 's')
                            : 'Draft'}
                    </Text>
                ) : book.progress ? (
                    <Text style={styles.status}>
                        {book.progress.finished ? 'Finished' : 'Chapter ' + (book.progress.chapter + 1)}
                    </Text>
                ) : null}
            </Pressable>
        );
    }
    return (
        <View style={styles.library}>
            {owner ? (
                <>
                    <Text accessibilityRole="header" style={styles.ownerTitle}>
                        Resources
                    </Text>
                    <Text style={styles.sub}>Create study notes and choose which schools can read them.</Text>
                    {query.data?.catalogue && !query.error && (
                        <Button
                            label="New book"
                            icon={Plus}
                            onPress={() => {
                                warn('');
                                notify('');
                                edit(blankDraft());
                            }}
                        />
                    )}
                </>
            ) : (
                <ScreenHeader
                    title="Resources"
                    icon={LibraryBig}
                    eyebrow="Study library"
                    description={query.data?.audience}
                />
            )}
            {query.error ? <ErrorBanner message={query.error} onRetry={query.reload} /> : null}
            {!!error && !detail && (
                <ErrorBanner
                    message={error}
                    onRetry={() => {
                        warn('');
                        query.refresh();
                    }}
                />
            )}
            {!!notice && <Notice message={notice} onDismiss={() => notify('')} />}
            <SearchField value={filter} onChangeText={search} placeholder="Find notes or subjects" />
            {!!subject && <Button label="All subjects" size="sm" variant="secondary" onPress={() => choose('')} />}
            {query.loading || pending ? <LoadingView message="Opening library…" /> : null}
            {!query.loading && !query.error && !rows.length && (
                <EmptyState
                    icon={BookOpen}
                    title={
                        subject || filter
                            ? 'No matching notes'
                            : owner
                              ? 'Publish your first book'
                              : 'Your reading shelf'
                    }
                    description={
                        filter
                            ? 'Try another title or subject.'
                            : subject
                              ? 'There are no notes for this subject yet. Choose All subjects to browse the library.'
                              : owner
                                ? 'Add chapters and choose schools. Drafts stay private until you publish.'
                                : 'When Skulbase shares notes for your subjects, read them here and pick up where you left off.'
                    }
                />
            )}
            {!query.error &&
                rows.map(({ title, items }) => (
                    <View key={items === reading ? 'reading' : items[0].subject_id} style={styles.section}>
                        <View style={styles.row}>
                            <Text accessibilityRole="header" style={styles.heading}>
                                {title}
                            </Text>
                            {!subject && items !== reading && items.length > 1 && (
                                <Button
                                    label="See all"
                                    variant="ghost"
                                    size="sm"
                                    onPress={() => choose(items[0].subject_id)}
                                />
                            )}
                        </View>
                        {subject ? (
                            <View style={styles.grid}>{items.map(tile)}</View>
                        ) : (
                            <ScrollView
                                horizontal
                                showsHorizontalScrollIndicator={false}
                                contentContainerStyle={styles.shelf}
                            >
                                {items.map(tile)}
                            </ScrollView>
                        )}
                    </View>
                ))}
            {draft && query.data?.catalogue ? (
                <ResourceEditor
                    initial={draft}
                    catalogue={query.data.catalogue}
                    save={save}
                    close={() => {
                        edit(undefined);
                        open(undefined);
                        query.refresh();
                    }}
                />
            ) : detail ? (
                <ResourceReader
                    book={detail}
                    error={error}
                    close={close}
                    save={saveProgress}
                    edit={owner ? () => edit(editDraft(detail)) : undefined}
                />
            ) : null}
        </View>
    );
}
const useStyles = makeStyles((colors) => ({
    ownerTitle: { fontFamily: fonts.bold, color: colors.foreground, fontSize: 22 },
    library: { gap: 14, paddingBottom: 24 },
    section: { gap: 12, marginTop: 4 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 },
    heading: { color: colors.foreground, fontFamily: fonts.bold, fontSize: 19, flex: 1 },
    shelf: { gap: 14, paddingBottom: 4 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 18 },
    gridBook: { width: '48%', gap: 5 },
    shelfBook: { width: 158, gap: 5 },
    title: { color: colors.foreground, fontFamily: fonts.bold, fontSize: 16, lineHeight: 22, marginTop: 4 },
    sub: { color: colors.muted, fontFamily: fonts.medium, fontSize: 12, lineHeight: 18 },
    status: { color: colors.primary, fontFamily: fonts.bold, fontSize: 12 },
}));
