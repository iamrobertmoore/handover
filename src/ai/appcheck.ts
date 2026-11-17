// App Check: Firebase only answers cloud requests that carry a token proving they come from this app.
// The live site gets its token from reCAPTCHA Enterprise. Local development uses a debug token kept in a
// git-ignored .env.local, so no secret is ever in the repository.
import type { FirebaseApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from 'firebase/app-check';

declare global {
  // Read by the App Check SDK before it starts.
  var FIREBASE_APPCHECK_DEBUG_TOKEN: string | boolean | undefined;
}

export function startAppCheck(app: FirebaseApp): AppCheck | null {
  const siteKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY;
  if (!siteKey) return null;
  const debug = import.meta.env.DEV ? import.meta.env.VITE_APPCHECK_DEBUG_TOKEN : undefined;
  if (debug) globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN = debug;
  return initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(siteKey), isTokenAutoRefreshEnabled: true });
}
