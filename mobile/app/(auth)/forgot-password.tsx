import React, { useRef, useState } from 'react';
import { Text } from 'react-native';
import { useSignIn } from '@clerk/clerk-expo';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { KeyRound, ShieldCheck } from 'lucide-react-native';
import { useSignInCodeVerification } from '@/lib/useSignInCodeVerification';
import { VerificationCodeStep } from '@/components/auth/VerificationCodeStep';
import { fonts } from '@/lib/theme';
import { clerkMessage } from '@/lib/useGoogleSignIn';
import {
    AuthError, AuthField, AuthFootnote, AuthLink, AuthPrimaryButton, AuthShell, AuthStack,
} from '@/components/auth/AuthShell';

const CODE_LENGTH = 6;
const MIN_PASSWORD = 8;

type Step = 'request' | 'reset';

/**
 * The web's /forgot-password: email a code, then set a new password. Also how
 * a Google-first account adds a password — Clerk links them by verified email.
 * Completing it signs the person in, which moves the app on by itself.
 */
export default function ForgotPasswordScreen() {
    const router = useRouter();
    const { isLoaded, signIn } = useSignIn();
    const verification = useSignInCodeVerification();
    const inFlight = useRef(false);
    const [step, setStep] = useState<Step>('request');
    const params = useLocalSearchParams<{ email?: string }>();
    const [email, setEmail] = useState(typeof params.email === 'string' ? params.email : '');
    const [code, setCode] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);

    const requestCode = async () => {
        if (!isLoaded || !signIn || !email.trim() || inFlight.current) return;
        inFlight.current = true;
        setLoading(true);
        setError(null);
        try {
            await signIn.create({ strategy: 'reset_password_email_code', identifier: email.trim() });
            setStep('reset');
        } catch (err) {
            setError(clerkMessage(err, { form_identifier_not_found: 'No account uses this email address.' }, 'We couldn’t send a code. Please try again.'));
        } finally {
            inFlight.current = false;
            setLoading(false);
        }
    };

    const resetPassword = async () => {
        if (!isLoaded || !signIn || inFlight.current || code.length !== CODE_LENGTH) return;
        if (password.length < MIN_PASSWORD) { setError(`Use at least ${MIN_PASSWORD} characters.`); return; }
        inFlight.current = true;
        setLoading(true);
        setError(null);
        try {
            // A rejected password can be corrected without reusing the consumed code.
            const attempt = signIn.status === 'needs_new_password'
                ? signIn
                : await signIn.attemptFirstFactor({ strategy: 'reset_password_email_code', code });
            const result = attempt.status === 'needs_new_password'
                ? await attempt.resetPassword({ password, signOutOfOtherSessions: true })
                : attempt;
            if (result.status !== 'needs_first_factor' && await verification.continueSignIn(result) !== 'unsupported') {
                setCode('');
                setPassword('');
                return;
            }
            setError('We couldn’t complete sign-in. Try signing in with your password or finish verification on the web.');
        } catch (err) {
            setError(clerkMessage(err, {
                form_code_incorrect: 'That code is wrong or has expired.',
                form_password_pwned: 'This password has appeared in a data breach. Choose a different one.',
                form_password_length_too_short: `Use at least ${MIN_PASSWORD} characters.`,
            }, 'We couldn’t reset your password. Please try again.'));
        } finally {
            inFlight.current = false;
            setLoading(false);
        }
    };

    if (verification.pending) {
        return (
            <AuthShell title="Verify your sign-in">
                <VerificationCodeStep pending={verification.pending} cooldown={verification.cooldown}
                    onVerify={verification.verifyCode} onResend={verification.resendCode}
                    onBack={() => router.replace('/(auth)/sign-in')} />
            </AuthShell>
        );
    }

    const backToRequest = () => {
        if (inFlight.current) return;
        setStep('request');
        setCode('');
        setPassword('');
        setError(null);
    };

    return (
        <AuthShell
            title={step === 'request' ? 'Reset your password' : 'Choose a new password'}
            subtitle={step === 'request'
                ? 'We’ll email you a code. This also works if you’ve only ever signed in with Google.'
                : <>Enter the code sent to <Text style={{ fontFamily: fonts.semibold }}>{email.trim()}</Text> and your new password.</>}
            footer={<AuthFootnote>Remembered it? <AuthLink label="Back to sign in" onPress={() => router.replace('/(auth)/sign-in')} /></AuthFootnote>}
        >
            {step === 'request' ? (
                <AuthStack>
                    <AuthError message={error} />
                    <AuthField
                        label="Email address"
                        value={email}
                        editable={!loading}
                        onChangeText={setEmail}
                        placeholder="you@school.com"
                        keyboardType="email-address"
                        autoCapitalize="none"
                        autoCorrect={false}
                        autoComplete="email"
                        autoFocus
                        invalid={error !== null}
                        returnKeyType="send"
                        onSubmitEditing={() => { if (email.trim()) void requestCode(); }}
                    />
                    <AuthPrimaryButton label="Send reset code" icon={KeyRound} onPress={() => void requestCode()} loading={loading} disabled={!isLoaded || !email.trim()} />
                </AuthStack>
            ) : (
                <AuthStack>
                    <AuthError message={error} />
                    <AuthField
                        label="Verification code"
                        value={code}
                        onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, CODE_LENGTH))}
                        keyboardType="number-pad"
                        textContentType="oneTimeCode"
                        autoComplete="one-time-code"
                        maxLength={CODE_LENGTH}
                        placeholder="123456"
                        autoFocus
                        hint="Use the most recent Skulbase email. Saving a password signs you out on other devices."
                    />
                    <AuthField
                        label="New password"
                        password
                        value={password}
                        onChangeText={setPassword}
                        placeholder={`At least ${MIN_PASSWORD} characters`}
                        autoComplete="new-password"
                        textContentType="newPassword"
                        returnKeyType="go"
                        onSubmitEditing={() => void resetPassword()}
                    />
                    <AuthPrimaryButton
                        label="Save password & sign in"
                        icon={ShieldCheck}
                        onPress={() => void resetPassword()}
                        loading={loading}
                        disabled={code.length !== CODE_LENGTH || !password}
                    />
                    <AuthFootnote>Wrong email? <AuthLink label="Use a different one" onPress={backToRequest} /></AuthFootnote>
                </AuthStack>
            )}
        </AuthShell>
    );
}
