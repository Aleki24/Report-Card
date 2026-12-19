import React, { useEffect, useRef } from 'react';
import { useRouter } from 'expo-router';
import { Platform } from 'react-native';
import { AuthError, AuthShell, AuthLink, AuthStack } from '@/components/auth/AuthShell';
import { VerificationCodeStep } from '@/components/auth/VerificationCodeStep';
import { useGoogleSignIn } from '@/lib/useGoogleSignIn';
import { useSignInCodeVerification } from '@/lib/useSignInCodeVerification';

/** A new Android process has no browser promise. Recover only the matching Clerk attempt. */
export default function SsoCallbackScreen() {
    const router = useRouter();
    const verification = useSignInCodeVerification();
    const { resume, error } = useGoogleSignIn(verification);
    const started = useRef(false);
    const android = Platform.OS === 'android';
    const back = () => router.replace('/(auth)/sign-in');

    useEffect(() => {
        if (!android || started.current) return;
        started.current = true;
        void resume();
    }, [android, resume]);

    if (verification.pending) {
        return <AuthShell title="Verify your sign-in">
            <VerificationCodeStep pending={verification.pending} cooldown={verification.cooldown}
                onVerify={verification.verifyCode} onResend={verification.resendCode} onBack={back} />
        </AuthShell>;
    }

    return (
        <AuthShell title={error || !android ? 'Sign-in interrupted' : 'Finishing sign-in…'}>
            <AuthStack>
                <AuthError message={android ? error : 'The previous sign-in was interrupted. Please start again.'} />
                {(error || !android) && <AuthLink label="Back to sign in" onPress={back} />}
            </AuthStack>
        </AuthShell>
    );
}
