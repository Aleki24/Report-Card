import { useAuth } from '@clerk/clerk-expo';
import { File, Paths } from 'expo-file-system';
import { randomUUID } from 'expo-crypto';
import { openSavedFile, saveToDevice } from '@/lib/saveFile';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Platform, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import { openBrowserAsync } from 'expo-web-browser';
import { WebView } from 'react-native-webview';
import { ArrowLeft, BookOpen, ChevronRight, LockKeyhole, Monitor, Radical } from 'lucide-react-native';
import { Button, Card, ListCard, Screen, SectionLabel } from '@/components/ui';
import { fonts, makeStyles, useTheme } from '@/lib/theme';
import { canNavigate, loadCatalog, readerURL, type Chapter, type StudyBook } from '@/lib/learningCatalog';

const digest = (text: string) => digestStringAsync(CryptoDigestAlgorithm.SHA256, text);

function Back({ label, onPress }: { label: string; onPress: () => void }) {
    const { colors } = useTheme();
    const styles = useStyles();
    return (
        <Pressable accessibilityRole="button" onPress={onPress} style={styles.back}>
            <ArrowLeft size={20} color={colors.primary} />
            <Text style={styles.link}>{label}</Text>
        </Pressable>
    );
}

function PremiumDownload({ book }: { book: StudyBook }) {
    const { getToken } = useAuth();
    const styles = useStyles();
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    async function save() {
        setBusy(true);
        setMessage('');
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 45000);
        let temp: File | undefined;
        try {
            const token = await getToken();
            if (!token) return setMessage('Sign in to download. Online reading is free.');
            const origin = process.env.EXPO_PUBLIC_API_URL;
            if (origin !== 'https://skulbase.com') throw Error();
            const url = origin + '/api/learning-resources/' + book.id + '/pdf';
            const res = await fetch(url, { headers: { Authorization: 'Bearer ' + token },
                signal: controller.signal, redirect: 'error', credentials: 'omit', cache: 'no-store' });
            if (res.status === 401) return setMessage('Sign in again to download.');
            if (res.status === 403) return setMessage('Downloads require personal Premium or an eligible paid school plan.');
            if (res.status !== 200 || res.url !== url || res.headers.get('content-type') !== 'application/pdf') throw Error();
            const data = new Uint8Array(await res.arrayBuffer());
            if (data.byteLength !== Number(res.headers.get('x-pdf-bytes')) ||
                data.slice(0, 5).join(',') !== '37,80,68,70,45') throw Error();
            temp = new File(Paths.cache, randomUUID() + '.pdf');
            temp.create();
            temp.write(data);
            const saved = await saveToDevice(temp, book.id + '.pdf', 'application/pdf');
            setMessage('Saved to ' + saved.folder);
            try { await openSavedFile(saved); }
            catch { setMessage('Saved to ' + saved.folder + '. Open the PDF there or read online.'); }
        } catch {
            setMessage('Download unavailable. Try again or read online.');
        } finally {
            clearTimeout(timeout);
            setBusy(false);
            try { if (temp?.exists) temp.delete(); } catch { /* OS cache cleanup */ }
        }
    }
    return <Card>
        <Button block label={busy ? 'Checking access…' : 'Download PDF · Premium'} icon={LockKeyhole}
            variant="secondary" disabled={busy} onPress={() => void save()} />
        {!!message && <Text accessibilityLiveRegion="polite" style={styles.body}>{message}</Text>}
    </Card>;
}

function Reader({ book, chapter, close }: { book: StudyBook; chapter?: Chapter; close: () => void }) {
    const styles = useStyles();
    const { colors } = useTheme();
    const [attempt, setAttempt] = useState(0);
    const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading');
    const [browserFailed, setBrowserFailed] = useState(false);
    const uri = readerURL(book, chapter?.anchor);

    useEffect(() => {
        if (status !== 'loading') return;
        const timer = setTimeout(() => setStatus('error'), 30000);
        return () => clearTimeout(timer);
    }, [attempt, status]);

    return (
        <SafeAreaView style={styles.reader}>
            <View style={styles.bar}>
                <Back label="Chapters" onPress={close} />
                <Text style={styles.caption} numberOfLines={2}>{chapter?.title ?? book.title}</Text>
            </View>
            {status === 'error' || Platform.OS === 'web' ? (
                <View style={styles.center}>
                    <Text style={styles.heading}>{book.title}</Text>
                    <Text accessibilityRole="alert" style={styles.body}>
                        {browserFailed ? 'Could not open the browser. Check your connection and try again.'
                            : Platform.OS === 'web' ? 'Read the free edition in your browser.'
                            : 'The reader could not load. Check your internet connection and try again.'}
                    </Text>
                    {Platform.OS !== 'web' && <Button label="Try again" onPress={() => {
                        setStatus('loading'); setBrowserFailed(false); setAttempt(n => n + 1);
                    }} />}
                    <Button label="Open in browser" variant="secondary" onPress={() => {
                        void openBrowserAsync(uri).catch(() => setBrowserFailed(true));
                    }} />
                </View>
            ) : (
                <>
                    {status === 'loading' && <ActivityIndicator accessibilityLabel="Loading book" color={colors.primary} />}
                    <WebView key={attempt} source={{ uri }} style={{ flex: 1 }}
                        // Intercept every scheme here instead of handing unmatched origins to Android intents.
                        originWhitelist={['*']} onShouldStartLoadWithRequest={req => canNavigate(book, req.url)}
                        javaScriptEnabled={false} domStorageEnabled={false} allowFileAccess={false}
                        allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false}
                        mixedContentMode="never" sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false}
                        onOpenWindow={() => setStatus('error')} onRenderProcessGone={() => setStatus('error')}
                        onLoad={() => setStatus(s => s === 'loading' ? 'ready' : s)}
                        onError={() => setStatus('error')} onHttpError={() => setStatus('error')} />
                </>
            )}
        </SafeAreaView>
    );
}

export function LearningResources({ onClose }: { onClose: () => void }) {
    const styles = useStyles();
    const { colors } = useTheme();
    const [books, setBooks] = useState<StudyBook[]>();
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [book, setBook] = useState<StudyBook>();
    const [reading, setReading] = useState<{ chapter?: Chapter }>();

    useEffect(() => {
        const controller = new AbortController();
        let active = true;
        const timer = setTimeout(() => { controller.abort(); if (active) setFailed(true); }, 15000);
        loadCatalog(controller.signal, digest)
            .then(result => { if (active && !controller.signal.aborted) setBooks(result); })
            .catch(() => { if (active) setFailed(true); })
            .finally(() => clearTimeout(timer));
        return () => { active = false; controller.abort(); clearTimeout(timer); };
    }, [attempt]);

    useEffect(() => {
        if (Platform.OS !== 'android') return;
        const sub = BackHandler.addEventListener('hardwareBackPress', () => {
            if (reading) setReading(undefined);
            else if (book) setBook(undefined);
            else onClose();
            return true;
        });
        return () => sub.remove();
    }, [book, reading, onClose]);

    if (book && reading) return <Reader book={book} chapter={reading.chapter} close={() => setReading(undefined)} />;
    if (book) return (
        <Screen key={book.id} header={<Back label="All books" onPress={() => setBook(undefined)} />}>
            <Text accessibilityRole="header" style={styles.pageTitle}>{book.title}</Text>
            <Text style={styles.body}>Grade 10 · {book.chapters.length} chapters</Text>
            <Button block label="Read from the start" icon={BookOpen} onPress={() => setReading({})} />
            {Platform.OS === 'android' && <PremiumDownload book={book} />}
            <SectionLabel>Chapters</SectionLabel>
            <ListCard>
                {book.chapters.map(chapter => (
                    <Pressable key={chapter.anchor} accessibilityRole="button" onPress={() => setReading({ chapter })}
                        style={({ pressed }) => [styles.chapter, pressed && { backgroundColor: colors.primarySoft }]}>
                        <Text style={styles.link}>{chapter.number}</Text>
                        <Text style={styles.chapterText}>{chapter.title}</Text>
                        <ChevronRight color={colors.muted} size={18} />
                    </Pressable>
                ))}
            </ListCard>
        </Screen>
    );

    return (
        <Screen key="catalog">
            <Back label="Back" onPress={onClose} />
            <Text accessibilityRole="header" style={styles.pageTitle}>Learning Resources</Text>
            <Text style={styles.body}>Free online study books for learners and teachers.</Text>
            {failed ? (
                <Card>
                    <Text accessibilityRole="alert" style={styles.body}>Couldn’t load the books. Check your internet connection and try again.</Text>
                    <Button block label="Retry" onPress={() => { setFailed(false); setAttempt(n => n + 1); }} />
                </Card>
            ) : !books ? <ActivityIndicator accessibilityLabel="Loading books" color={colors.primary} /> : (
                <>
                    <SectionLabel>Grade 10</SectionLabel>
                    {books.map(item => {
                        const maths = item.id === 'g10-core-mathematics';
                        const Icon = maths ? Radical : Monitor;
                        return (
                            <Pressable key={item.id} accessibilityRole="button"
                                accessibilityLabel={item.title + ', ' + item.chapters.length + ' chapters. Browse chapters'}
                                onPress={() => setBook(item)}
                                style={({ pressed }) => [styles.cover, { backgroundColor: maths ? '#164499' : '#075955', opacity: pressed ? 0.8 : 1 }]}>
                                <Icon color="white" size={30} />
                                <Text style={styles.title}>{item.title}</Text>
                                <Text style={styles.meta}>{item.chapters.length} chapters · {item.pages} pages</Text>
                                <View style={styles.action}>
                                    <Text style={styles.cta}>Browse chapters</Text>
                                    <ChevronRight size={19} color="white" />
                                </View>
                            </Pressable>
                        );
                    })}
                    <Text style={styles.body}>Independent supplemental preview. Teacher review is pending. These books are not approved by KICD or KNEC.</Text>
                </>
            )}
        </Screen>
    );
}

const useStyles = makeStyles(c => ({
    pageTitle: { fontFamily: fonts.displayHeavy, fontSize: 26, color: c.foreground, marginBottom: 6 },
    chapter: { minHeight: 56, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderColor: c.border },
    chapterText: { flex: 1, color: c.foreground, fontFamily: fonts.semibold, fontSize: 15, lineHeight: 22 },
    reader: { flex: 1, backgroundColor: c.background },
    bar: { paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 16 },
    back: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8 },
    link: { color: c.primary, fontFamily: fonts.bold, fontSize: 16 },
    caption: { flex: 1, fontFamily: fonts.medium, color: c.muted },
    center: { flex: 1, justifyContent: 'center', padding: 24, gap: 14 },
    cover: { borderRadius: 20, padding: 20, marginBottom: 16, gap: 6 },
    title: { fontSize: 23, fontFamily: fonts.displayHeavy, color: 'white', marginTop: 10 },
    meta: { fontSize: 15, color: '#e1f1ff', fontFamily: fonts.medium },
    action: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14 },
    cta: { color: 'white', fontFamily: fonts.bold, fontSize: 16 },
    lock: { flexDirection: 'row', gap: 12, alignItems: 'center', marginTop: 18 },
    heading: { color: c.foreground, fontSize: 16, fontFamily: fonts.bold },
    body: { color: c.muted, fontSize: 15, lineHeight: 23, fontFamily: fonts.regular },
}));
