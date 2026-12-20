import React, { useRef, useState } from 'react';
import * as Updates from 'expo-updates';
import { Mail } from 'lucide-react-native';
import { googlePicker } from '@/lib/googleDevice';
import { recoveryEmail } from '@/lib/signInRecovery';
import type { useGoogleSignIn } from '@/lib/useGoogleSignIn';
import { describeCodeError } from '@/lib/useSignInCodeVerification';
import {
    AuthDivider, AuthError, AuthField, AuthFootnote, AuthLink, AuthPrimaryButton, AuthShell, AuthStack, GoogleButton,
} from './AuthShell';

interface Props {
    initialEmail: string;
    google: ReturnType<typeof useGoogleSignIn>;
    ready: boolean;
    sendEmail: (email: string) => Promise<boolean>;
    onBack: () => void;
}

/** A user-initiated alternative to opening the same Google account picker again. */
export function GoogleRecovery({ initialEmail, google, ready, sendEmail, onBack }: Props) {
    const [value, setValue] = useState(initialEmail);
    const [sending, setSending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const inFlight = useRef(false);
    const email = recoveryEmail(value);
    const busy = google.loading || sending;
    const disabled = !ready || !email || busy;
    const release = Updates.isEmbeddedLaunch ? 'Built-in version' : Updates.updateId?.slice(-8);

    const submit = async (method: 'google' | 'email') => {
        if (!email || disabled || inFlight.current) return;
        inFlight.current = true;
        setError(null);
        google.clearError();
        try {
            if (method === 'google') {
                await google.startForEmail(email);
            } else {
                setSending(true);
                if (!await sendEmail(email)) {
                    setError('Email sign-in is unavailable for this address. Check your email or use your Skulbase password.');
                }
            }
        } catch (err) {
            setError(describeCodeError(err));
        } finally {
            setSending(false);
            inFlight.current = false;
        }
    };

    return (
        <AuthShell title="Sign-in help" subtitle="Use the email linked to your Skulbase account."
            footer={Updates.channel && release ? <AuthFootnote>{Updates.channel} · {release}{googlePicker ? ' · Android sign-in' : ''}</AuthFootnote> : null}>
            <AuthStack>
                <AuthField label="Account email" value={value}
                    onChangeText={text => { setValue(text); setError(null); google.clearError(); }}
                    placeholder="you@example.com" autoCapitalize="none" autoCorrect={false}
                    autoComplete="email" keyboardType="email-address" textContentType="emailAddress"
                    editable={!busy} hint={value.trim() && !email ? 'Enter a valid email address.' : undefined} />
                <AuthError message={error ?? google.error} />
                <AuthFootnote>Google will use this email to find your account and ask you to confirm access.</AuthFootnote>
                <GoogleButton label={googlePicker ? 'Use Google in browser' : undefined} onPress={() => void submit('google')} loading={google.loading} disabled={disabled} />
                <AuthDivider label="or stay in Skulbase" />
                <AuthPrimaryButton label="Email me a sign-in code" icon={Mail} onPress={() => void submit('email')}
                    loading={sending} disabled={disabled} />
                <AuthFootnote>{busy ? 'Please wait…' : <AuthLink label="Back to sign in" onPress={onBack} />}</AuthFootnote>
            </AuthStack>
        </AuthShell>
    );
}
