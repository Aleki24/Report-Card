import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React, { useMemo, useState } from 'react';
import { Text, TextInput, View, useWindowDimensions, type ColorValue } from 'react-native';
import { Redirect, useRouter, type Href } from 'expo-router';
import { BookOpen, LifeBuoy, LogOut, Search, type LucideIcon } from 'lucide-react-native';
import { fonts, makeStyles, radius, shadowFor, spacing, useTheme } from '@/lib/theme';
import { hueForHref, pageIdentity } from '@/lib/hues';
import { useSignOut } from '@/lib/useSignOut';
import { useCurrentUser } from '@/lib/UserContext';
import { isRoleIn, type UserRole } from '@/lib/roles';
import { ProfileBar } from './dashboard/Hero';
import { PressScale } from './dashboard/kit';
import { Card, IconTile, ListCard, ListRow, Screen, ScreenHeader } from './ui';

/** A tab bar icon: the web menu's Lucide icon in the tab's tint. */
export function TabIcon({ icon: Icon, color }: { icon: LucideIcon; color: ColorValue }) {
    return <Icon size={24} color={color as string} strokeWidth={2} />;
}

/**
 * Renders a role's tab tree only for that role and sends anyone else to "/",
 * which opens their own: a deep link or a switched role never shows another
 * role's screens, whose APIs would refuse the caller.
 */
export function RoleGroup({ roles, children }: { roles: readonly UserRole[]; children: React.ReactNode }) {
    const { role } = useCurrentUser();
    return isRoleIn(role, roles) ? <>{children}</> : <Redirect href="/" />;
}

/**
 * Shared by the staff, student and parent tab trees. `shift` animates tab
 * changes, `freezeOnBlur` stops hidden tabs re-rendering behind the visible
 * one, and a scene background avoids a white flash between screens.
 */
export function useTabScreenOptions() {
    const { colors } = useTheme();
    const { bottom } = useSafeAreaInsets();
    const { fontScale } = useWindowDimensions();
    return useMemo(() => ({
    animation: 'shift' as const,
    // Each screen draws its own heading (ScreenHeader, the dashboard greeting, a detail's name),
    // so the bar title only repeated it and pushed content down.
    headerShown: false,
    freezeOnBlur: true,
    sceneStyle: { backgroundColor: colors.background },
    tabBarActiveTintColor: colors.primary,
    tabBarInactiveTintColor: colors.muted,
    tabBarLabelStyle: { fontFamily: fonts.semibold, fontSize: 11 },
    tabBarHideOnKeyboard: true,
    tabBarLabelPosition: 'below-icon' as const,
    tabBarActiveBackgroundColor: colors.primarySoft,
    tabBarItemStyle: { borderRadius: 30, overflow: 'hidden' as const },
    // Keep the dock in layout so the last action on each screen remains reachable.
    tabBarStyle: {
        marginHorizontal: 12, marginBottom: Math.max(bottom, 12), marginTop: 6,
        height: 68 + Math.max(0, fontScale - 1) * 14,
        paddingHorizontal: 6, paddingTop: 6, paddingBottom: 6,
        borderRadius: 34, borderWidth: 1, borderColor: colors.border,
        backgroundColor: colors.card, shadowColor: '#132a52',
        shadowOffset: { width: 0, height: 5 }, shadowRadius: 12,
        shadowOpacity: 0.17, elevation: 9,
    },
    headerStyle: { backgroundColor: colors.card },
    headerTitleStyle: { color: colors.foreground, fontFamily: fonts.display, fontSize: 20 },
    headerShadowVisible: false,
    }), [colors, bottom, fontScale]);
}

export interface MoreItem {
    key: string;
    title: string;
    description: string;
    icon: LucideIcon;
    href: string;
}

/** Sections in the web menu's order; anything unlisted follows. */
const SECTION_ORDER = ['Academics', 'Insights', 'School', 'My school', 'Finance', 'Welfare', 'Operations', 'Communication', 'Administration', 'Platform', 'Account'];

/**
 * Everything the viewer can open that isn't on the tab bar — the web's
 * "More" sheet, as a launcher: who you are, a search, then each section's
 * destinations as coloured tiles, and help and sign-out at the foot.
 */
export function MoreList({ items, description }: { items: readonly MoreItem[]; description?: string }) {
    const { tones, colors } = useTheme();
    const styles = useStyles();
    const router = useRouter();
    const { width } = useWindowDimensions();
    const { signOut, signingOut } = useSignOut();
    const [query, setQuery] = useState('');
    const columns = width >= 900 ? 6 : width >= 600 ? 4 : 3;

    // One grid in the web menu's section order, as the web's More sheet: no
    // half-empty rows under a section with one or two pages.
    const pages = useMemo(() => {
        const q = query.trim().toLowerCase();
        const rank = (item: MoreItem) => {
            const i = SECTION_ORDER.indexOf(pageIdentity(item.href)?.eyebrow ?? '');
            return i === -1 ? SECTION_ORDER.length : i;
        };
        const learning: MoreItem = {
            key: 'learning-resources', title: 'Learning Resources', icon: BookOpen,
            description: 'Free Grade 10 study books, mathematics and computer studies', href: '/learning-resources',
        };
        return [learning, ...items]
            .filter((i) => !q || `${i.title} ${i.description}`.toLowerCase().includes(q))
            .map((item, index) => ({ item, index }))
            .sort((a, b) => rank(a.item) - rank(b.item) || a.index - b.index)
            .map(({ item }) => item);
    }, [items, query]);

    return (
        <Screen>
            <ScreenHeader title="More" description={description} />
            <Card style={styles.profile}><ProfileBar /></Card>
            <View style={styles.search}>
                <Search size={16} color={colors.muted} />
                <TextInput value={query} onChangeText={setQuery} placeholder="Find a page…" placeholderTextColor={colors.placeholder} style={styles.searchInput} autoCorrect={false} accessibilityLabel="Find a page" />
            </View>
            {pages.length === 0 ? <Text style={styles.none}>No page matches “{query.trim()}”.</Text> : (
                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>PAGES</Text>
                    <View style={styles.grid}>
                        {pages.map((item) => {
                            const tone = tones[hueForHref(item.href)];
                            const Icon = item.icon;
                            return (
                                <View key={item.key} style={{ width: `${100 / columns}%`, padding: 4 }}>
                                    <PressScale onPress={() => router.push(item.href as Href)} style={styles.tile} accessibilityRole="link" accessibilityLabel={`${item.title}. ${item.description}`}>
                                        <View style={[styles.tileIcon, { backgroundColor: tone.bg }]}><Icon size={20} color={tone.fg} strokeWidth={2.1} /></View>
                                        <Text style={styles.tileTitle} numberOfLines={2}>{item.title}</Text>
                                    </PressScale>
                                </View>
                            );
                        })}
                    </View>
                </View>
            )}
            <ListCard style={{ marginTop: spacing.lg }}>
                <ListRow
                    title="Help & guides"
                    subtitle="Step-by-step guides for your role, and how to reach support"
                    left={<IconTile icon={LifeBuoy} />}
                    onPress={() => router.push('/help')}
                />
                <ListRow
                    title={signingOut ? 'Signing out…' : 'Sign out'}
                    danger
                    left={<IconTile icon={LogOut} color={colors.danger} background={colors.dangerBg} />}
                    onPress={() => void signOut()}
                />
            </ListCard>
        </Screen>
    );
}

const useStyles = makeStyles((colors) => ({
    profile: { paddingBottom: 0, marginBottom: spacing.md },
    search: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, minHeight: 46, borderRadius: radius.xl, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, marginBottom: spacing.sm },
    searchInput: { flex: 1, fontSize: 14, fontFamily: fonts.regular, color: colors.foreground, paddingVertical: 8 },
    none: { fontSize: 13, fontFamily: fonts.regular, color: colors.muted, textAlign: 'center', paddingVertical: spacing.lg },
    section: { marginTop: spacing.md },
    sectionTitle: { fontSize: 11, fontFamily: fonts.bold, color: colors.muted, letterSpacing: 1, marginBottom: 4, marginLeft: 2 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 },
    tile: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md, paddingHorizontal: 6, borderRadius: radius.xxl, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, minHeight: 92, ...shadowFor(colors) },
    tileIcon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
    tileTitle: { fontSize: 12, lineHeight: 15, fontFamily: fonts.semibold, color: colors.foreground, textAlign: 'center' },
}));
