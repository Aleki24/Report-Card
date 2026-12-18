import React, { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { ArrowRight, BookOpen, ClipboardPenLine } from 'lucide-react-native';
import { Button, Card, Notice } from '@/components/ui';
import { fonts, spacing, useTheme } from '@/lib/theme';
import { examTypeLabel } from '@/lib/academics';
import type { ExamSlot, Term } from '@/lib/types';
import { teacherPapers, teachingHint, termLabel } from '@shared/marks/teaching';

interface Props {
    view: 'entry' | 'results' | 'publish';
    papers: ExamSlot[];
    terms: Term[];
    term: Term | null;
    windows: ReadonlyMap<string, string>;
    onSelect: (paper: ExamSlot) => void;
    onTerm: (id: string) => void;
    onRefresh: () => void;
    request: React.ReactNode;
    requestError: string;
}

export function SubjectPapers({ view, papers, terms, term, windows, onSelect, onTerm, onRefresh, request, requestError }: Props) {
    const { colors } = useTheme();
    const [query, setQuery] = useState('');
    const rows = teacherPapers(papers, term?.id ?? '', windows, view === 'publish');
    const visible = rows.filter(p => [p.subject_name, p.grade_name, p.grade_stream_name, p.name, examTypeLabel(p.exam_type)]
        .join(' ').toLowerCase().includes(query.toLowerCase().trim()));
    const hint = teachingHint(term ?? undefined, terms, view === 'publish' && papers.some(p => p.term_id === term?.id));
    const other = hint.other;
    const assigned = [...new Set(term?.teaching ?? [])].sort();
    const title = { fontSize: 17, fontFamily: fonts.bold, color: colors.foreground };
    const body = { fontSize: 14, lineHeight: 21, fontFamily: fonts.regular, color: colors.muted };

    return <View style={{ gap: spacing.md }}>
        <View style={{ padding: 18, borderRadius: 22, backgroundColor: '#123979', gap: 9, overflow: 'hidden' }}>
            <View pointerEvents="none" style={{ width: 175, height: 175, borderRadius: 90, borderWidth: 26, borderColor: '#ffffff0c', position: 'absolute', right: -36, top: -65 }} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                <BookOpen size={16} color="#abe9ff" />
                <Text style={{ fontFamily: fonts.bold, color: '#abe9ff', fontSize: 12, letterSpacing: 1 }}>MY SUBJECTS</Text>
            </View>
            <Text style={{ ...title, fontSize: 21, color: '#fff' }}>{view === 'entry' ? 'My mark sheets' : view === 'results' ? 'My results' : 'Release my papers'}</Text>
            {term && <Text style={{ ...body, color: '#dceaff' }}>{termLabel(term)}</Text>}
            {assigned.map(item => <Text key={item} style={{ fontFamily: fonts.bold, fontSize: 13, color: '#fff' }}>{item}</Text>)}
        </View>
        {!rows.length ? <Card>
            <View style={{ gap: 12 }}>
                <ClipboardPenLine size={25} color={colors.primary} />
                <Text style={title}>{hint.title}</Text>
                <Text style={body}>{hint.text}</Text>
                {other && <Button label={'View ' + termLabel(other)} onPress={() => onTerm(other.id)} />}
                <Button variant="secondary" label="Refresh papers" onPress={onRefresh} />
            </View>
        </Card> : <>
            {request}
            {requestError ? <Notice tone="danger" message={requestError} /> : null}
            {rows.length > 4 && <TextInput accessibilityLabel="Find a paper" placeholder="Subject, class or exam" placeholderTextColor={colors.muted}
                value={query} onChangeText={setQuery} style={{ ...body, color: colors.foreground, borderWidth: 1, borderRadius: 14, borderColor: colors.border, padding: 12 }} />}
            {!visible.length && <Button label="No matches · Clear search" variant="secondary" onPress={() => setQuery('')} />}
            {visible.map(p => (
                <Pressable accessibilityRole="button" key={p.id} onPress={() => onSelect(p)} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
                    <Card>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                            <View style={{ flex: 1, gap: 4 }}>
                                <Text style={{ ...body, fontFamily: fonts.bold, color: colors.primary }}>{p.grade_stream_name || p.grade_name}</Text>
                                <Text style={title}>{p.subject_name}</Text>
                                <Text style={body}>{examTypeLabel(p.exam_type)} · Out of {p.max_score}</Text>
                                <Text style={{ ...body, fontSize: 12 }}>{p.status === 'APPROVED' ? 'Released' : windows.get(p.grade_id) === p.exam_type ? 'Marking now' : 'Not released'}</Text>
                            </View>
                            <ArrowRight size={20} color={colors.primary} />
                        </View>
                    </Card>
                </Pressable>
            ))}
        </>}
    </View>;
}
