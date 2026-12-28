import { ClerkProvider, useAuth, useSession, useUser } from '@clerk/clerk-expo';
import { useSignOut } from '@/lib/useSignOut';
import { tokenCache } from '@clerk/clerk-expo/token-cache';
import { resourceCache } from '@clerk/clerk-expo/resource-cache';
import { Stack, router, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { PlusJakartaSans_400Regular } from '@expo-google-fonts/plus-jakarta-sans/400Regular';
import { PlusJakartaSans_500Medium } from '@expo-google-fonts/plus-jakarta-sans/500Medium';
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import { PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans/800ExtraBold';
import { useEffect, useState } from 'react';
import { TriangleAlert } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { UserProvider, useCurrentUser } from '@/lib/UserContext';
import { ToastProvider } from '@/components/Toast';
import { FileViewerProvider } from '@/components/FileViewer';
import { BILLING_OWNER_EMAIL } from '@shared/school-billing';
import { OwnerDashboard } from '@/components/platform/OwnerDashboard';
import { Onboarding } from '@/components/Onboarding';
import { ErrorBanner } from '@/components/ui';
import { BrandLoader } from '@/components/Loader';
import { clearCache } from '@/lib/queryCache';
import { radius, spacing, fonts, makeStyles, useTheme, ThemeProvider } from '@/lib/theme';
import { STAFF_ROLES, isRoleIn } from '@/lib/roles';
import { describeError } from '@/lib/fatalErrorAlert';
import { useLiveUpdates } from '@/lib/useLiveUpdates';

SplashScreen.preventAutoHideAsync().catch(() => {});

// Expo inlines EXPO_PUBLIC_* only in app code, not inside node_modules, so
// Clerk cannot read this itself in a release build: pass it explicitly.
const CLERK_PUBLISHABLE_KEY = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;

// The families named in `fonts` (lib/theme.tsx); the keys are the family names.
const FONT_FILES = { PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold };

const SUPPORTED_ROLES = [...STAFF_ROLES, 'STUDENT', 'PARENT'] as const;

/** Every dead end before the app opens offers a way out, so an account is never stuck on one screen. */
function SignOutButton({ compact = false }: { compact?: boolean }) {
    const styles = useStyles();
    const { signOut, signingOut } = useSignOut();
    return (
        <Pressable onPress={() => void signOut()} disabled={signingOut} accessibilityRole="button" style={compact ? styles.compact : styles.signOutButton}>
            <Text style={compact ? styles.compactText : styles.signOutText}>{signingOut ? "Signing out…" : "Sign out"}</Text>
        </Pressable>
    );
}

function UnsupportedAccountScreen({ title = 'Account not ready', reason }: { title?: string; reason: string }) {
    const styles = useStyles();
    return (
        <View style={styles.centered}>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.body}>{reason}</Text>
            <SignOutButton />
        </View>
    );
}

/**
 * The one navigator for the whole app, always mounted while it is shown.
 * Protected groups send signed-out users to (auth) and signed-in users away
 * from it; redirecting from a layout that renders no navigator loops forever.
 */
function RootStack({ signedIn }: { signedIn: boolean }) {
    const { colors } = useTheme();
    return (
        <Stack screenOptions={{ headerShown: false, animation: 'fade', contentStyle: { backgroundColor: colors.background } }}>
            <Stack.Protected guard={signedIn}>
                <Stack.Screen name="index" />
                <Stack.Screen name="staff" />
                <Stack.Screen name="student" />
                <Stack.Screen name="parent" />
                <Stack.Screen name="account/delete" options={{ animation: 'slide_from_right' }} />
            </Stack.Protected>
            <Stack.Protected guard={!signedIn}>
                <Stack.Screen name="(auth)" />
            </Stack.Protected>
            {/* Open signed in or out, as on the web: user guides, support and result verification. */}
            <Stack.Screen name="learning-resources" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="help/index" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="help/[slug]" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="help/contact" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="verify/[studentId]" options={{ animation: 'slide_from_right' }} />
        </Stack>
    );
}

function RoleGate() {
    const { user, isLoaded } = useUser();
    const owner = user?.primaryEmailAddress?.emailAddress.trim().toLowerCase() === BILLING_OWNER_EMAIL;
    const styles = useStyles();
    const { loading, error, deactivated, role, needsOnboarding, studentRecordMissing, reload } = useCurrentUser();

    useEffect(() => {
        if (!loading) SplashScreen.hideAsync().catch(() => {});
    }, [loading]);

    if (!isLoaded || loading) return <BrandLoader />;

    if (deactivated) {
        return <UnsupportedAccountScreen title="Account deactivated" reason={error ?? 'Your account has been deactivated. Please contact your administrator.'} />;
    }

    if (owner && (needsOnboarding || !role || !isRoleIn(role, SUPPORTED_ROLES) || error)) {
        return <OwnerDashboard key={user?.id} controls={<SignOutButton compact />} />;
    }

    if (error) {
        return (
            <View style={styles.centered}>
                <ErrorBanner message={error} onRetry={reload} />
                <SignOutButton />
            </View>
        );
    }

    if (needsOnboarding) return <Onboarding />;

    if (studentRecordMissing) {
        return (
            <UnsupportedAccountScreen
                title="Student record not set up"
                reason={`You signed in${user?.primaryEmailAddress ? ' as ' + user.primaryEmailAddress.emailAddress : ''}. This account is listed as a student without an enrolment. If you teach here, sign out and use the email on your staff record. Otherwise ask your school administrator to check your enrolment.`}
            />
        );
    }

    if (!isRoleIn(role, SUPPORTED_ROLES)) {
        return (
            <UnsupportedAccountScreen reason="Your account is pending setup with your school administrator. Once your role is assigned, sign out and back in here." />
        );
    }

    return <RootStack signedIn />;
}

function AuthGate() {
    const { isLoaded, isSignedIn, sessionId, userId } = useAuth();
    const { session } = useSession();

    useEffect(() => {
        if (isLoaded) SplashScreen.hideAsync().catch(() => {});
    }, [isLoaded]);

    // Signed out (or never signed in): nothing of an earlier account stays cached on the phone.
    useEffect(() => {
        if (isLoaded && !isSignedIn) void clearCache();
    }, [isLoaded, isSignedIn]);

    if (!isLoaded) return null;

    // Clerk treats a pending session as signed out. Never loop back to Google
    // or grant access to school data while an account task is outstanding.
    if (session?.status === 'pending') {
        const task = session.currentTask?.key;
        const action = task === 'reset-password' ? 'reset your password'
            : task === 'setup-mfa' ? 'set up two-step verification'
            : task === 'choose-organization' ? 'choose your organisation' : 'complete your account setup';
        return <UnsupportedAccountScreen title="One more step"
            reason={`Sign in at skulbase.com to ${action}, then sign out here and sign in again.`} />;
    }

    if (!isSignedIn) return <RootStack signedIn={false} />;

    return (
        <UserProvider key={sessionId ?? userId}>
            <FileViewerProvider>
                <RoleGate />
            </FileViewerProvider>
        </UserProvider>
    );
}

function MissingConfigScreen() {
    const styles = useStyles();
    useEffect(() => {
        SplashScreen.hideAsync().catch(() => {});
    }, []);

    return (
        <View style={styles.centered}>
            <Text style={styles.title}>App not configured</Text>
            <Text style={styles.body}>This build is missing its sign-in key. Please install the latest version of the app.</Text>
        </View>
    );
}

/**
 * Shown instead of closing the app when a screen throws: a calm message and
 * two ways on. The technical detail stays out of sight until asked for, so it
 * can still be copied into a report.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
    const styles = useStyles();
    const { colors } = useTheme();
    const [details, setDetails] = useState(false);
    useEffect(() => {
        SplashScreen.hideAsync().catch(() => {});
    }, []);

    return (
        <ScrollView contentContainerStyle={styles.errorScroll}>
            <View style={styles.errorIcon}><TriangleAlert size={28} color={colors.warningText} /></View>
            <Text style={styles.title}>This screen didn’t open</Text>
            <Text style={styles.body}>Try again. If it keeps happening, go home and come back to it.</Text>
            <View style={styles.errorActions}>
                <Pressable onPress={() => void retry()} style={styles.retryButton} accessibilityRole="button">
                    <Text style={styles.retryText}>Try again</Text>
                </Pressable>
                <Pressable onPress={() => router.replace('/')} style={styles.homeButton} accessibilityRole="button">
                    <Text style={styles.homeText}>Go home</Text>
                </Pressable>
            </View>
            <Pressable onPress={() => setDetails((d) => !d)} hitSlop={8} accessibilityRole="button">
                <Text style={styles.detailsLink}>{details ? 'Hide details' : 'Show details'}</Text>
            </Pressable>
            {details ? <Text selectable style={styles.errorDetail}>{describeError(error)}</Text> : null}
        </ScrollView>
    );
}

function ThemedStatusBar() {
    const { scheme } = useTheme();
    return <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} animated />;
}

/** Keeps the app on the latest published update (see useLiveUpdates). */
function LiveUpdates() {
    useLiveUpdates();
    return null;
}

export default function RootLayout() {
    // A font that fails to load falls back to the system font rather than blocking the app.
    const [fontsLoaded, fontError] = useFonts(FONT_FILES);
    if (!fontsLoaded && !fontError) return null;
    if (!CLERK_PUBLISHABLE_KEY) return <MissingConfigScreen />;

    return (
        <ThemeProvider>
            <KeyboardProvider>
                {/* The resource cache keeps Clerk's settings, the signed-in client and its last session
                    token on the phone, so the app opens without a connection on the data it last loaded. */}
                <ClerkProvider publishableKey={CLERK_PUBLISHABLE_KEY} tokenCache={tokenCache} __experimental_resourceCache={resourceCache}>
                    <ThemedStatusBar />
                    <ToastProvider>
                        <LiveUpdates />
                        <AuthGate />
                    </ToastProvider>
                </ClerkProvider>
            </KeyboardProvider>
        </ThemeProvider>
    );
}

const useStyles = makeStyles((colors) => ({
    centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, backgroundColor: colors.background, gap: spacing.md },
    title: { fontSize: 18, fontFamily: fonts.display, color: colors.foreground },
    body: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted, textAlign: 'center' },
    compact: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.sm },
    compactText: { color: colors.muted, fontFamily: fonts.semibold, fontSize: 13 },
    signOutButton: { borderWidth: 1, borderColor: colors.danger, borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: spacing.xl, marginTop: spacing.md },
    signOutText: { color: colors.danger, fontFamily: fonts.bold },
    errorScroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, backgroundColor: colors.background, gap: spacing.md },
    errorIcon: { width: 56, height: 56, borderRadius: radius.xl, backgroundColor: colors.warningBg, alignItems: 'center', justifyContent: 'center' },
    errorActions: { flexDirection: 'row', gap: spacing.sm, alignSelf: 'stretch', marginTop: spacing.sm },
    errorDetail: { fontSize: 11, color: colors.muted, fontFamily: 'monospace', alignSelf: 'stretch' },
    retryButton: { flex: 1, alignItems: 'center', backgroundColor: colors.primary, borderRadius: radius.lg, paddingVertical: 14 },
    retryText: { color: colors.white, fontFamily: fonts.bold },
    homeButton: { flex: 1, alignItems: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, paddingVertical: 14 },
    homeText: { color: colors.foreground, fontFamily: fonts.bold },
    detailsLink: { fontSize: 12, fontFamily: fonts.semibold, color: colors.muted, marginTop: spacing.sm },
}));
