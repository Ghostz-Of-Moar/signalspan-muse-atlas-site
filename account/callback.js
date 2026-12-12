import { openAccountClient } from './client.js';

const status = document.querySelector('#callback-status');
const parameters = new URLSearchParams(location.search);
const codes = parameters.getAll('code');
const callbackFailed = parameters.has('error') || parameters.has('error_code') || Boolean(location.hash);
history.replaceState(null, '', '/account/callback/');

async function completeSignIn() {
    if (callbackFailed || codes.length !== 1 || !codes[0]) {
        status.textContent = "I couldn’t finish signing you in. Go back to your account to try again.";
        return;
    }
    status.textContent = 'Completing sign-in.';
    try {
        const client = await openAccountClient();
        if (!client) throw new Error('Sign-in unavailable');
        const { data, error } = await client.auth.exchangeCodeForSession(codes[0]);
        if (error || !data.session) throw new Error('Sign-in failed');
        location.replace('/account/');
    } catch {
        status.textContent = "I couldn’t finish signing you in. Go back to your account in this tab to try again.";
    }
}

completeSignIn();
