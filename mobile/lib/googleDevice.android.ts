import { requireOptionalNativeModule } from 'expo';
import { randomUUID } from 'expo-crypto';
import type { GoogleDevice, GooglePicker } from './nativeGoogle';

// Public audience of Clerk's existing Skulbase Google connection. Android
// matches the installed package and signing certificate in Google Cloud.
const webClientId = '629390759582-ujl78ja6ttae5l52foscponmnopnm832.apps.googleusercontent.com';
const moduleForAndroid = requireOptionalNativeModule<GoogleDevice>('ClerkGoogleSignIn');

export const googlePicker: GooglePicker | null = moduleForAndroid
    ? { module: moduleForAndroid, webClientId, nonce: randomUUID }
    : null;
