import { NoteBody, StudyDownloads } from './NoteBody';
import React, { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { ArrowLeft, BookOpen, ChevronRight, Pencil } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import { fonts, makeStyles, useTheme } from '@/lib/theme';
import { Button, ButtonRow, ChipSelect, ErrorBanner, Screen } from '@/components/ui';
import {
    COVERS,
    audienceLabel,
    chapterLabel,
    subCount,
    coverLines,
    type Book,
    type Detail,
    type Progress,
} from '@shared/study-resources';

export function CoverArt({ book }: { book: Book }) {
    const styles = useStyles();
    const { ink, accent } = COVERS[book.cover];
    return (
        <LinearGradient
            colors={[ink, ink, accent + '99']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1.5, y: 1.3 }}
            style={[styles.art, { backgroundColor: ink }]}
        >
            <Svg style={styles.waves} viewBox="0 0 180 142" width="100%" height="64%">
                {coverLines.map((d) => (
                    <Path key={d} d={d} stroke={accent} fill="none" opacity={0.75} />
                ))}
            </Svg>
            <View style={styles.brand}>
                <BookOpen size={15} color="white" />
                <Text style={styles.brandLabel}>SKULBASE</Text>
            </View>
            <Text style={styles.subject} numberOfLines={3}>
                {book.subject}
            </Text>
            <Text style={styles.tag}>{book.grade}</Text>
        </LinearGradient>
    );
}

export function ResourceReader({
    book,
    close,
    edit,
    save,
    error,
}: {
    book: Detail;
    close: () => void;
    edit?: () => void;
    save: (progress: Progress) => void;
    error: string;
}) {
    const styles = useStyles();
    const { colors } = useTheme();
    const [topic, pick] = useState(0);
    const [part, read] = useState<number | null>(null);
    const [font, size] = useState(18);
    const theme = COVERS[book.cover];
    const chapter = part === null ? null : book.chapters[part];
    const topics = chapter?.subStrands ?? [];
    const selected = topics[topic];
    const more = topic + 1 < topics.length;
    const body = [topic === 0 && chapter?.body, selected && '## ' + selected.title, selected?.body]
        .filter(Boolean)
        .join('\n\n');
    const start = book.progress && !book.progress.finished ? book.progress.chapter : 0;
    function turn(chapter: number, finished = false) {
        pick(0);
        read(finished ? null : chapter);
        if (!edit) save({ chapter, finished });
    }
    const back = () => (part !== null ? read(null) : close());
    return (
        <Modal visible onRequestClose={back} animationType="slide">
            <Screen key={part === null ? 'contents' : part + '-' + topic}>
                <View style={styles.bar}>
                    <Button
                        variant="secondary"
                        size="sm"
                        label={chapter ? 'Contents' : 'Resources'}
                        icon={ArrowLeft}
                        onPress={back}
                    />
                    {chapter ? (
                        <View style={styles.brand}>
                            <Button
                                label="A−"
                                variant="secondary"
                                size="sm"
                                disabled={font <= 16}
                                onPress={() => size(font - 2)}
                            />
                            <Button
                                label="A+"
                                variant="secondary"
                                size="sm"
                                disabled={font >= 26}
                                onPress={() => size(font + 2)}
                            />
                        </View>
                    ) : edit ? (
                        <Button label="Manage book" icon={Pencil} size="sm" onPress={edit} />
                    ) : null}
                </View>
                {!!error && <ErrorBanner message={error} />}
                {chapter && part !== null ? (
                    <View style={styles.stack}>
                        <View style={styles.track}>
                            <View
                                style={[
                                    styles.fill,
                                    { width: (((part + 1) / book.chapter_count) * 100 + '%') as `${number}%` },
                                ]}
                            />
                        </View>
                        <Text style={styles.meta}>
                            {book.title} · {part + 1} of {book.chapter_count}
                        </Text>
                        <Text style={styles.title} accessibilityRole="header">
                            {chapter.title}
                        </Text>
                        {!!topics.length && (
                            <ChipSelect
                                label="Sub-strand"
                                layout="picker"
                                value={String(topic)}
                                options={topics.map((s, j) => ({
                                    value: String(j),
                                    label: part + 1 + '.' + (j + 1) + ' ' + s.title,
                                }))}
                                onChange={(j) => pick(Number(j))}
                            />
                        )}
                        <NoteBody body={body} font={font} />
                        <StudyDownloads
                            book={book.id}
                            owner={!!edit}
                            files={[...(topic === 0 ? (chapter.files ?? []) : []), ...(selected?.files ?? [])]}
                        />
                        <ButtonRow>
                            {(!!part || !!topic) && (
                                <Button
                                    label="Previous"
                                    variant="secondary"
                                    onPress={() => (topic ? pick(topic - 1) : turn(part - 1))}
                                />
                            )}
                            {more ? (
                                <Button label="Next sub-strand" onPress={() => pick(topic + 1)} />
                            ) : part === book.chapter_count - 1 ? (
                                <Button label="Finish reading" onPress={() => turn(part, true)} />
                            ) : (
                                <Button label="Next chapter" onPress={() => turn(part + 1)} />
                            )}
                        </ButtonRow>
                    </View>
                ) : (
                    <>
                        <View style={[styles.hero, { backgroundColor: theme.ink }]}>
                            <View style={styles.preview}>
                                <CoverArt book={book} />
                            </View>
                            <Text style={[styles.meta, { color: theme.accent, textAlign: 'center' }]}>
                                {book.subject} · {audienceLabel(book)}
                            </Text>
                            <Text accessibilityRole="header" style={[styles.title, styles.heroText]}>
                                {book.title}
                            </Text>
                            {!!book.summary && (
                                <Text style={[styles.summary, styles.heroText]}>{book.summary}</Text>
                            )}
                            <Pressable accessibilityRole="button" style={styles.cta} onPress={() => turn(start)}>
                                <BookOpen color={theme.ink} size={18} />
                                <Text style={[styles.heading, { color: theme.ink }]}>
                                    {book.progress?.finished
                                        ? 'Read again'
                                        : book.progress
                                          ? 'Continue reading'
                                          : 'Start reading'}
                                </Text>
                            </Pressable>
                        </View>
                        <Text accessibilityRole="header" style={styles.contents}>
                            Contents · {chapterLabel(book.chapter_count)}
                        </Text>
                        <View style={styles.toc}>
                            {book.chapters.map((c, i) => (
                                <Pressable
                                    key={i}
                                    accessibilityRole="button"
                                    style={styles.row}
                                    onPress={() => turn(i)}
                                >
                                    <Text style={styles.meta}>{String(i + 1).padStart(2, '0')}</Text>
                                    <Text style={styles.chapter}>
                                        {c.title}
                                        {!!c.subStrands?.length && (
                                            <Text style={styles.meta}>{'\n' + subCount(c)}</Text>
                                        )}
                                    </Text>
                                    {book.progress?.chapter === i && !book.progress.finished && (
                                        <Text style={styles.meta}>Resume</Text>
                                    )}
                                    <ChevronRight size={17} color={colors.muted} />
                                </Pressable>
                            ))}
                        </View>
                    </>
                )}
            </Screen>
        </Modal>
    );
}

const useStyles = makeStyles((colors) => ({
    art: { width: '100%', aspectRatio: 0.8, borderRadius: 15, padding: 14, overflow: 'hidden' },
    waves: { position: 'absolute', bottom: 0, left: 0 },
    brand: { flexDirection: 'row', gap: 6, alignItems: 'center' },
    brandLabel: { fontSize: 10, letterSpacing: 1.4, fontFamily: fonts.bold, color: 'white' },
    subject: { marginTop: 12, color: 'white', fontFamily: fonts.bold, fontSize: 17, lineHeight: 22 },
    tag: {
        alignSelf: 'flex-start',
        marginTop: 'auto',
        paddingVertical: 4,
        paddingHorizontal: 8,
        borderRadius: 8,
        color: 'white',
        backgroundColor: '#00000066',
        fontFamily: fonts.semibold,
        fontSize: 12,
    },
    stack: { gap: 18 },
    bar: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        marginBottom: 18,
    },
    track: { height: 6, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.border },
    fill: { height: 6, backgroundColor: colors.primary },
    meta: { color: colors.primary, fontFamily: fonts.bold, fontSize: 13 },
    title: {
        fontFamily: fonts.display,
        fontSize: 26,
        lineHeight: 34,
        letterSpacing: -0.5,
        color: colors.foreground,
    },
    heading: { fontFamily: fonts.bold },
    hero: { alignItems: 'center', padding: 20, borderRadius: 24, gap: 12 },
    preview: { width: 144, borderWidth: 1, borderRadius: 16, borderColor: '#ffffff44' },
    summary: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 23 },
    heroText: { color: 'white', textAlign: 'center' },
    cta: {
        flexDirection: 'row',
        gap: 8,
        alignItems: 'center',
        backgroundColor: 'white',
        paddingHorizontal: 18,
        paddingVertical: 14,
        borderRadius: 14,
    },
    contents: { marginTop: 22, marginBottom: 12, fontFamily: fonts.bold, fontSize: 18, color: colors.foreground },
    toc: {
        backgroundColor: colors.card,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: colors.border,
        overflow: 'hidden',
    },
    row: {
        flexDirection: 'row',
        gap: 12,
        padding: 16,
        alignItems: 'center',
        borderBottomWidth: 0.5,
        borderColor: colors.border,
    },
    chapter: { flex: 1, fontSize: 16, fontFamily: fonts.semibold, color: colors.foreground },
}));
