import React from 'react';
import { useRouter } from 'expo-router';
import { AuthShell, AuthLink } from '@/components/auth/AuthShell';

/** Cold start after Android has discarded the original Google sign-in flow. */
export default function SsoCallbackScreen() {
    const router = useRouter();
    return (
        <AuthShell title="Resume sign-in" subtitle="The previous sign-in was interrupted. Please start again.">
            <AuthLink label="Back to sign in" onPress={() => router.replace('/(auth)/sign-in')} />
        </AuthShell>
    );
}
