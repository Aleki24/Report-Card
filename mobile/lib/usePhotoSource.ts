import { useAuth } from '@clerk/clerk-expo';
import { useEffect, useRef, useState } from 'react';

export function usePhotoSource(uri?: string | null) {
    const { getToken, userId } = useAuth();
    const tokenRef = useRef(getToken);
    tokenRef.current = getToken;
    const [session, setSession] = useState<{ uri: string; token: string; id: string }>();
    const base = process.env.EXPO_PUBLIC_API_URL;
    const secured = !!base && uri?.startsWith(base + '/api/school/photos/');
    useEffect(() => {
        if (!secured || !uri || !userId) return;
        let active = true;
        void tokenRef.current().then(token => {
            if (active && token) setSession({ uri, token, id: userId });
        }).catch(() => undefined);
        return () => { active = false; };
    }, [secured, uri, userId]);
    if (!uri) return undefined;
    if (!secured) return { uri };
    return session?.uri === uri && session.id === userId
        ? { uri, headers: { Authorization: 'Bearer ' + session.token } } : undefined;
}
