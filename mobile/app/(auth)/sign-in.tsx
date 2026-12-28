import React, { useCallback, useState } from 'react';
import { Platform } from 'react-native';
import { useClerk, useSignIn } from '@clerk/clerk-expo';
import * as WebBrowser from 'expo-web-browser';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { LogIn } from 'lucide-react-native';
import { publicPost } from '@/lib/api';
import { describeAuthError, useGoogleSignIn } from '@/lib/useGoogleSignIn';
import { useSignInCodeVerification } from '@/lib/useSignInCodeVerification';
import {
    AuthDivider, AuthError, AuthField, AuthFootnote, AuthLink, AuthPrimaryButton, AuthShell, AuthStack, GoogleButton, Wordmark,
} from '@/components/auth/AuthShell';
import { VerificationCodeStep } from '@/components/auth/VerificationCodeStep';
import { GoogleRecovery } from '@/components/auth/GoogleRecovery';
import { googlePicker } from '@/lib/googleDevice';
import { askConfirm } from '@/lib/confirm';
import { clearCache } from '@/lib/queryCache';
import { bounded } from '@/lib/googleSession';
import { canResetSignIn, recoveryEmail, resetPhoneSession } from '@/lib/signInRecovery';
import { Notice } from '@/components/ui';

WebBrowser.maybeCompleteAuthSession();

/**
 * Teachers and students sign in with the username their school gave them.
 * Username may not be an enabled Clerk identifier, so resolve it to the
 * account's email first — the same step the web login takes. Falls back to
 * the raw value if the lookup fails, letting Clerk report "not found".
 */
async function resolveIdentifier(value: string): Promise<string> {
    if (value.includes('@')) return value;
    try {
        const { email } = await publicPost<{ email?: string | null }>('/api/auth/resolve-identifier', { identifier: value });
        return email || value;
    } catch {
        return value;
    }
}

/** The web's /login. A completed sign-in moves the app on by itself (root layout). */
export default function SignInScreen() {
    const router = useRouter();
    const { created, email } = useLocalSearchParams<{ created?: string; email?: string }>();
    const { isLoaded, signIn } = useSignIn();
    const clerk = useClerk();
    const verification = useSignInCodeVerification();
    const google = useGoogleSignIn(verification);

    const [identifier, setIdentifier] = useState(typeof email === 'string' ? email : '');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const [googleHelp, setGoogleHelp] = useState(false);
    const [notice, setNotice] = useState('');
    const reset = async () => {
        if (loading || google.loading || !await askConfirm(
            'Reset sign-in on this phone?',
            'This ends the saved Skulbase session on this phone. Your Google account, school data and other devices stay unchanged.',
            'Reset sign-in',
        )) return;
        setLoading(true);
        setNotice('');
        setError(null);
        google.clearError();
        try {
            const outcome = await resetPhoneSession(clerk, bounded);
            if (outcome === 'changed') {
                setError('Your session changed. Reopen Skulbase before trying again.');
                return;
            }
            await clearCache();
            setPassword('');
            setNotice(outcome === 'reset' ? 'Sign-in reset. Choose your account to continue.' : 'No saved session found. You can sign in again.');
        } catch {
            setError('Could not reset sign-in. Check your connection and try again. (G-SESSION-OPEN)');
        } finally {
            setLoading(false);
        }
    };
    const recover = () => {
        if (loading || google.loading) return;
        const address = identifier.trim();
        router.push({ pathname: '/(auth)/forgot-password', params: address.includes('@') ? { email: address } : {} });
    };

    const handleSignIn = useCallback(async () => {
        if (!isLoaded || !signIn || loading || google.loading) return;
        setNotice('');
        setError(null);
        google.clearError();
        setLoading(true);
        try {
            const resolved = await resolveIdentifier(identifier.trim());
            const result = await signIn.create({ identifier: resolved, password });
            const outcome = await verification.continueSignIn(result, { identifier: resolved, password });
            if (outcome === 'unsupported') {
                setError('This account needs a verification method the app doesn’t support yet. Please sign in on the web.');
            }
        } catch (err) {
            setError(describeAuthError(err, 'Sign in failed.'));
        } finally {
            setLoading(false);
        }
    }, [isLoaded, signIn, identifier, password, verification, google, loading]);

    const canSubmit = isLoaded && identifier.trim().length > 0 && password.length > 0;

    if (Platform.OS === 'android' && googleHelp && !verification.pending) {
        return <GoogleRecovery initialEmail={recoveryEmail(identifier) ?? ''} google={google} ready={isLoaded}
            sendEmail={verification.signInByEmail}
            onBack={() => { google.clearError(); setGoogleHelp(false); }} />;
    }

    return (
        <AuthShell
            title={verification.pending ? 'Check your inbox' : 'Welcome back'}
            subtitle={verification.pending ? 'Confirm it’s you to finish signing in.' : <>Sign in to your <Wordmark /> account to continue</>}
            footer={verification.pending ? null : (
                <>
                    <AuthFootnote><AuthLink label="Learning Resources" onPress={() => router.push('/learning-resources')} /> · Read free without signing in</AuthFootnote>
                    <AuthFootnote>Don’t have an account? <AuthLink label="Create one" onPress={() => router.push('/(auth)/sign-up')} /></AuthFootnote>
                    <AuthFootnote>First time? <AuthLink label="Activate your account" onPress={() => router.push('/(auth)/activate')} /></AuthFootnote>
                    <AuthFootnote>Need help? <AuthLink label="Read the user guides" onPress={() => router.push('/help')} /></AuthFootnote>
                </>
            )}
        >
            {verification.pending ? (
                <VerificationCodeStep
                    pending={verification.pending}
                    cooldown={verification.cooldown}
                    onVerify={verification.verifyCode}
                    onResend={verification.resendCode}
                    onBack={verification.reset}
                />
            ) : (
                <AuthStack>
                    {created ? <Notice tone="success" message="Account created! Sign in with your credentials." /> : null}
                    {!!notice && <Notice tone="success" message={notice} />}
                    <AuthError message={error} />
                    {Platform.OS === 'android' && !loading && !google.loading && canResetSignIn(error ?? google.error) && (
                        <AuthFootnote><AuthLink label="Reset sign-in on this phone" onPress={() => void reset()} /></AuthFootnote>
                    )}
                    <AuthField
                        label="Email or username"
                        value={identifier}
                        onChangeText={setIdentifier}
                        autoCapitalize="none"
                        autoCorrect={false}
                        keyboardType="email-address"
                        textContentType="username"
                        autoComplete="username"
                        placeholder="Enter your email or username"
                        returnKeyType="next"
                    />
                    <AuthField
                        label="Password"
                        password
                        value={password}
                        onChangeText={setPassword}
                        textContentType="password"
                        autoComplete="current-password"
                        placeholder="Enter your password"
                        returnKeyType="go"
                        onSubmitEditing={() => { if (canSubmit) void handleSignIn(); }}
                        hint={<AuthLink label="Forgot password?" onPress={recover} />}
                    />
                    <AuthPrimaryButton label="Sign In" icon={LogIn} onPress={() => void handleSignIn()} loading={loading} disabled={!canSubmit || google.loading} />
                    <AuthDivider />
                    <AuthError message={google.error} />
                    <GoogleButton onPress={() => { setNotice(''); setError(null); void google.start(); }} loading={google.loading} disabled={!isLoaded || loading} />
                    {!google.loading && !loading && (
                        <AuthFootnote>
                            {googleHelp ? (
                                <>If Google asks again, choose “Try another way” if offered. If codes stop arriving, pause requests. You can also sign in with your Skulbase password or{' '}
                                    <AuthLink label="set one using your account email" onPress={recover} />.</>
                            ) : (
                                <AuthLink label={Platform.OS === 'android' ? (googlePicker ? 'More sign-in options' : 'Google stuck? Try another way') : 'Trouble verifying with Google?'}
                                    onPress={() => { setError(null); google.clearError(); setGoogleHelp(true); }} />
                            )}
                        </AuthFootnote>
                    )}
                </AuthStack>
            )}
        </AuthShell>
    );
}
