import React, { useRef, useState } from 'react';
import { Text, View, Pressable, TextInput } from 'react-native';
import { useApi } from '@/lib/api';
import { askConfirm } from '@/lib/confirm';
import { Button } from '@/components/ui';
import { fonts, makeStyles } from '@/lib/theme';
import { SvgXml } from 'react-native-svg';
import { studyFigure, figureNames, insertFigure } from '@shared/study-figures';
import {
    formatLines,
    textTools,
    noteBlocks,
    libraryUrl,
    studyFileUrl,
    STUDY_FILE_TYPES,
    STUDY_FILE_LIMIT,
    type SubStrand,
    type StudyFile,
} from '@shared/study-resources';

export function NoteBody({ body, font = 18 }: { body: string; font?: number }) {
    const s = useStyles();
    return (
        <View style={s.stack}>
            {noteBlocks(body).map(({ kind, text, marker }, i) => {
                const art = kind === 'subheading' ? studyFigure(text) : null;
                if (art)
                    return (
                        <View key={i} style={{ gap: 8 }}>
                            <View
                                accessible
                                accessibilityRole="image"
                                accessibilityLabel={art.description}
                                style={{ width: '100%', aspectRatio: 600 / art.height }}
                            >
                                <SvgXml xml={art.svg} width="100%" height="100%" />
                            </View>
                            <Text style={[s.small, { textAlign: 'center' }]}>{text}</Text>
                        </View>
                    );
                if (kind === 'code')
                    return (
                        <Text
                            key={i}
                            selectable
                            style={{
                                fontFamily: 'monospace',
                                fontSize: font * 0.9,
                                lineHeight: font * 1.5,
                                color: '#e0f2fe',
                                backgroundColor: '#020617',
                                borderRadius: 12,
                                padding: 12,
                            }}
                        >
                            {text}
                        </Text>
                    );
                const heading = kind === 'heading' || kind === 'subheading';
                return (
                    <View style={kind === 'key' ? s.key : undefined} key={i}>
                        {kind === 'key' && <Text style={s.label}>KEY POINT</Text>}
                        <Text
                            selectable
                            accessibilityRole={heading ? 'header' : undefined}
                            style={[
                                s.text,
                                {
                                    fontSize: font + (kind === 'heading' ? 4 : heading ? 2 : 0),
                                    lineHeight: Math.ceil(font * 1.7),
                                },
                                heading && s.heading,
                                kind === 'subheading' && s.accent,
                            ]}
                        >
                            {marker ? <Text style={s.label}>{marker + '  '}</Text> : null}
                            {text.split(/(\*\*[^*]+\*\*)/g).map((part, j) =>
                                j % 2 ? (
                                    <Text style={s.bold} key={j}>
                                        {part.slice(2, -2)}
                                    </Text>
                                ) : (
                                    part
                                ),
                            )}
                        </Text>
                    </View>
                );
            })}
        </View>
    );
}

export function StudyDownloads({
    files,
    owner,
    book,
    remove,
}: {
    files: StudyFile[];
    owner: boolean;
    book: string;
    remove?: (id: string) => void;
}) {
    const s = useStyles();
    const api = useApi();
    const [busy, wait] = useState(false);
    const [notice, notify] = useState('');
    if (!files.length) return null;
    async function download(file: StudyFile) {
        wait(true);
        notify('Saving…');
        try {
            const saved = await api.download(
                studyFileUrl(owner, book, file),
                file.name,
                STUDY_FILE_TYPES[file.extension],
            );
            notify('Saved to ' + saved.folder);
        } catch {
            notify('Could not save the file. Check your connection and access.');
        } finally {
            wait(false);
        }
    }
    return (
        <View style={s.stack}>
            <Text style={s.heading}>Attachments</Text>
            {files.map((f) => (
                <View style={s.file} key={f.id}>
                    <Pressable
                        accessibilityRole="button"
                        disabled={busy}
                        onPress={() => download(f)}
                        style={s.grow}
                    >
                        <Text style={s.label}>{f.name}</Text>
                        <Text style={s.small}>Download · {Math.ceil(f.size / 1024)} KB</Text>
                    </Pressable>
                    {remove && (
                        <Button
                            size="sm"
                            label="Remove"
                            variant="ghost"
                            onPress={async () => {
                                if (await askConfirm('Remove attachment?', f.name, 'Remove')) remove(f.id);
                            }}
                        />
                    )}
                </View>
            ))}
            {!!notice && <Text style={s.small}>{notice}</Text>}
        </View>
    );
}
export function NoteComposer({
    item,
    book,
    write,
    label,
    wait,
    warn,
}: {
    item: SubStrand;
    book: string;
    write: (change: Partial<SubStrand>) => void;
    label: string;
    wait: (busy: boolean) => void;
    warn: (error: string) => void;
}) {
    const api = useApi();
    const s = useStyles();
    const area = useRef<TextInput>(null);
    const selection = useRef({ start: 0, end: 0 });
    const [preview, show] = useState(false);
    const [uploading, status] = useState(false);
    const files = item.files ?? [];
    async function attach() {
        wait(true);
        status(true);
        try {
            const picked = await api.pickFile(Object.values(STUDY_FILE_TYPES));
            if (!picked) return;
            if (picked.size && picked.size > STUDY_FILE_LIMIT) {
                warn('Choose a file up to 3 MB.');
                return;
            }
            const { data } = await api.sendForm<{ data: StudyFile }>(
                'POST',
                libraryUrl(true) + '/files?book=' + book,
                {},
                { file: picked },
            );
            if (!data?.id) throw new Error('Unable to attach this file.');
            write({ files: [...files, data] });
        } catch (e) {
            warn(e instanceof Error ? e.message : 'Upload failed. Please try again.');
        } finally {
            wait(false);
            status(false);
        }
    }
    const [choosing, choose] = useState(false);
    function illustrate(name: string) {
        const result = insertFigure(item.body, selection.current.end, name);
        if (!result) {
            warn('Make room for the figure by shortening this section.');
            return;
        }
        write({ body: result.body });
        choose(false);
        selection.current = { start: result.cursor, end: result.cursor };
        requestAnimationFrame(() => {
            area.current?.focus();
            area.current?.setSelection?.(result.cursor, result.cursor);
        });
    }
    function format(prefix: string) {
        const { start, end } = selection.current;
        const { body, cursor } = formatLines(item.body, start, end, prefix);
        write({ body });
        requestAnimationFrame(() => {
            area.current?.focus();
            area.current?.setSelection?.(cursor, cursor);
        });
    }
    return (
        <View style={s.stack}>
            <View style={s.line}>
                <Text style={[s.grow, s.heading]}>{label}</Text>
                <Button
                    size="sm"
                    variant="secondary"
                    label={preview ? 'Edit text' : 'Reader preview'}
                    onPress={() => show(!preview)}
                />
            </View>
            {preview ? (
                <View style={s.stack}>
                    <Text style={s.heading}>{item.title}</Text>
                    <NoteBody body={item.body || 'Add notes to see them here.'} />
                </View>
            ) : (
                <>
                    <View style={s.row}>
                        {Object.entries({ ...textTools, 'Plain text': '' }).map(([name, prefix]) => (
                            <Pressable
                                key={name}
                                accessibilityRole="button"
                                onPress={() => format(prefix)}
                                style={s.tool}
                            >
                                <Text style={s.label}>{name}</Text>
                            </Pressable>
                        ))}
                    </View>
                    <Button
                        size="sm"
                        variant="ghost"
                        label={choosing ? 'Close figures' : 'Insert figure'}
                        onPress={() => choose(!choosing)}
                    />
                    {choosing && (
                        <View style={s.row}>
                            {figureNames.map((name) => (
                                <Pressable
                                    key={name}
                                    accessibilityRole="button"
                                    onPress={() => illustrate(name)}
                                    style={s.tool}
                                >
                                    <Text style={s.label}>{name}</Text>
                                </Pressable>
                            ))}
                        </View>
                    )}
                    <TextInput
                        ref={area}
                        accessibilityLabel={label}
                        multiline
                        textAlignVertical="top"
                        style={s.area}
                        value={item.body}
                        maxLength={40000}
                        onSelectionChange={(e) => {
                            selection.current = e.nativeEvent.selection;
                        }}
                        onChangeText={(body) => write({ body })}
                        placeholder="Write or paste your notes here…"
                        placeholderTextColor={s.small.color}
                    />
                    <Text style={s.small}>Select lines to format them. Use **bold** for emphasis.</Text>
                </>
            )}
            <StudyDownloads
                owner
                book={book}
                files={files}
                remove={preview ? undefined : (id) => write({ files: files.filter((f) => f.id !== id) })}
            />
            {!preview && files.length < 5 && (
                <>
                    <Button
                        label={uploading ? 'Attaching…' : 'Attach file'}
                        size="sm"
                        variant="secondary"
                        onPress={attach}
                    />
                    <Text style={s.small}>PDF, JPG or PNG · 3 MB each · {files.length}/5</Text>
                </>
            )}
        </View>
    );
}
const useStyles = makeStyles((colors) => ({
    stack: { gap: 13 },
    text: { fontFamily: fonts.regular, color: colors.foreground },
    bold: { fontFamily: fonts.bold },
    heading: { fontFamily: fonts.bold, color: colors.foreground, fontSize: 17 },
    accent: { color: colors.primary },
    label: { fontFamily: fonts.semibold, color: colors.primary, fontSize: 14 },
    key: {
        padding: 14,
        gap: 4,
        borderRadius: 9,
        borderLeftWidth: 4,
        borderLeftColor: colors.primary,
        backgroundColor: colors.primarySoft,
    },
    line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    grow: { flex: 1 },
    file: {
        padding: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.border,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    small: { fontSize: 13, lineHeight: 19, color: colors.muted, fontFamily: fonts.regular },
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    tool: {
        minHeight: 40,
        justifyContent: 'center',
        paddingHorizontal: 10,
        borderRadius: 10,
        backgroundColor: colors.primarySoft,
    },
    area: {
        minHeight: 180,
        maxHeight: 380,
        padding: 12,
        fontFamily: fonts.regular,
        color: colors.foreground,
        fontSize: 16,
        lineHeight: 24,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.border,
    },
}));
