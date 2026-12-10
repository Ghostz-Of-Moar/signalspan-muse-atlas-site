import { accountConfig } from './config.js';

const knownProviders = new Set(['google', 'apple']);
export const availableProviders = accountConfig.verifiedProviders.filter(
    (provider) => knownProviders.has(provider),
);
const storageKey = 'signalspan-web-account';
export const callbackUrl = new URL('/account/callback/', accountConfig.siteOrigin).href;

export function hasLocalAccountSession() {
    try {
        return window.sessionStorage.getItem(storageKey) !== null;
    } catch {
        return false;
    }
}

export async function openAccountClient() {
    if (location.origin !== accountConfig.siteOrigin) return null;
    if (window.top !== window.self || !window.isSecureContext || !globalThis.crypto?.subtle) {
        throw new Error('A secure top-level page is required');
    }
    if (!availableProviders.length || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(accountConfig.publishableKey || '')) {
        return null;
    }

    const storage = window.sessionStorage;
    const checkKey = 'signalspan-account-storage-check';
    storage.setItem(checkKey, '1');
    storage.removeItem(checkKey);

    await new Promise((resolve, reject) => {
        const sdk = document.createElement('script');
        sdk.src = new URL('./vendor/supabase.js', import.meta.url).href;
        sdk.integrity = 'sha384-52qrr4g2otI6DO3GY9aVkrMvpcIQmZsUFXzMF3SqV/x7cWDxfdXmNBaNj1lio1MV';
        sdk.addEventListener('load', resolve, { once: true });
        sdk.addEventListener('error', reject, { once: true });
        document.head.append(sdk);
    });
    return globalThis.supabase.createClient(accountConfig.projectUrl, accountConfig.publishableKey, {
        auth: {
            flowType: 'pkce',
            detectSessionInUrl: false,
            persistSession: true,
            autoRefreshToken: true,
            storage,
            storageKey,
        },
    });
}

export function isProviderRedirect(url) {
    try {
        const redirect = new URL(url);
        return redirect.origin === new URL(accountConfig.projectUrl).origin
            && redirect.pathname === '/auth/v1/authorize';
    } catch {
        return false;
    }
}
