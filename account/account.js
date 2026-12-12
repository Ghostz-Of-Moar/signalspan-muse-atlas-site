import { availableProviders, callbackUrl, hasLocalAccountSession, isProviderRedirect, openAccountClient } from './client.js';

const title = document.querySelector('#page-title');
const status = document.querySelector('#account-status');
const signIn = document.querySelector('#sign-in');
const signedIn = document.querySelector('#signed-in');
const signOut = document.querySelector('#sign-out');
const providers = [...document.querySelectorAll('[data-provider]')];
const controls = [signOut, ...providers];

let client;
let busy = false;

function setBusy(value) {
    busy = value;
    for (const control of controls) {
        if (value) control.setAttribute('aria-disabled', 'true');
        else control.removeAttribute('aria-disabled');
    }
}

function showSignedOut() {
    signedIn.hidden = true;
    signIn.hidden = false;
    for (const button of providers) {
        button.hidden = !availableProviders.includes(button.dataset.provider);
    }
}

async function beginSignIn(provider) {
    if (busy || !availableProviders.includes(provider)) return;
    setBusy(true);
    status.textContent = 'Opening your sign-in provider.';
    try {
        const { data, error } = await client.auth.signInWithOAuth({
            provider,
            options: { redirectTo: callbackUrl, skipBrowserRedirect: true },
        });
        if (error || !isProviderRedirect(data.url)) throw new Error('Unexpected sign-in destination');
        location.assign(data.url);
    } catch {
        status.textContent = "I couldn't start sign-in. Choose your sign-in provider again.";
        setBusy(false);
    }
}

async function endSession() {
    if (busy) return;
    setBusy(true);
    try {
        const { error } = await client.auth.signOut({ scope: 'local' });
        if (error) throw error;
        showSignedOut();
        status.textContent = 'You signed out.';
        title.focus();
    } catch {
        status.textContent = "I couldn't sign you out. Choose Sign out to try again.";
    } finally {
        setBusy(false);
    }
}

async function loadAccount() {
    status.textContent = 'Checking account access.';
    try {
        client = await openAccountClient();
        if (!client) {
            status.textContent = 'Account sign-in is unavailable.';
            return;
        }
        const { data, error } = await client.auth.getUser();
        if (error && error.name !== 'AuthSessionMissingError') throw error;
        if (data?.user && !data.user.is_anonymous) {
            signedIn.hidden = false;
        } else {
            showSignedOut();
        }
        status.textContent = '';
        client.auth.onAuthStateChange((event) => {
            if (event === 'SIGNED_OUT' && !signedIn.hidden && !hasLocalAccountSession()) {
                showSignedOut();
                status.textContent = 'You signed out.';
            }
        });
    } catch {
        status.textContent = "I couldn't check whether you're signed in. Reload this page and I'll try again.";
    }
}

for (const button of providers) {
    button.addEventListener('click', () => beginSignIn(button.dataset.provider));
}
signOut.addEventListener('click', endSession);

window.addEventListener('pageshow', (event) => {
    if (event.persisted) location.reload();
});
loadAccount();
