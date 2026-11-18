import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
export function startAppCheck(app) {
    const siteKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY;
    if (!siteKey)
        return null;
    const debug = import.meta.env.DEV ? import.meta.env.VITE_APPCHECK_DEBUG_TOKEN : undefined;
    if (debug)
        globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN = debug;
    return initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(siteKey), isTokenAutoRefreshEnabled: true });
}
