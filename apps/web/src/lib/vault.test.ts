// @vitest-environment jsdom
import type { VaultStatus } from '@reverie/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement, useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findByText, keyDown, mount, press, typeInto, waitFor, waitForIdle } from '../testing/render';
import { ACCOUNT_PASSWORD_MARKUP, LOCK_SECRET_MARKUP, toSecretMarkup } from '../testing/secret-fields';
import { NO_SECRET, startVaultServer, STOPPED_PIN, toRefusal, WITH_PASSWORD, WITH_PIN } from '../testing/vault-server';
import { apiClient } from './api/client';
import { vaultStatusQuery } from './api/vault';
import { useVault, VaultProvider } from './vault';

vi.mock('./auth', () => ({ useAuth: () => ({ isAuthenticated: false }) }));

// The shake of a refused try measures the page, which jsdom does not do.
window.scrollTo = () => {};

const answered = vi.fn();
const openLockSettings = vi.fn();
let server: ReturnType<typeof startVaultServer>;
let client: QueryClient;
let view: ReturnType<typeof mount> | undefined;

function AskToUnlock() {
    const { requestUnlock } = useVault();

    useEffect(() => {
        void requestUnlock('folder-1').then(answered);
    }, [requestUnlock]);

    return null;
}

/** A status held from long before the prompt opened, so only one fetched since can pass for the current one. */
const LONG_AGO = 0;

/** Opens the prompt for a folder, and waits for the status it asks the server for to come or fail. `cached` is a status the app already holds. */
async function openPrompt(status: VaultStatus, cached?: VaultStatus) {
    server = startVaultServer(status);
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    if (cached) client.setQueryData(vaultStatusQuery.queryKey, cached, { updatedAt: LONG_AGO });

    client.setQueryData(['sections', 'tree'], [{ id: 'folder-1', name: 'Taxes', children: [] }]);

    const provider = createElement(VaultProvider, { onOpenLockSettings: openLockSettings }, createElement(AskToUnlock));

    view = mount(createElement(QueryClientProvider, { client }, provider));
    await untilStatusAnswered();
}

/** The dialog is drawn and has stopped saying that it is checking: the status came, or the request failed. */
async function untilStatusAnswered() {
    await waitFor(() => {
        expect(dialog()).not.toBeNull();
        expect(dialog()?.textContent).not.toContain('Checking how this folder opens.');
    });
}

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const field = () => document.querySelector<HTMLInputElement>('[role="dialog"] input')!;
const errors = () => Array.from(document.querySelectorAll('[role="dialog"] .text-destructive'), (element) => element.textContent);
const unlocks = () => server.sentTo('/vault/unlock');
const sent = (password: string) => ({ password, folder_id: 'folder-1' });

/** Types into the field, and waits for the request that typing may have sent (a PIN sends itself on its last digit). */
async function enter(typed: string) {
    await typeInto(field(), typed);
    await waitForIdle(client);
}

async function submit(typed: string) {
    await typeInto(field(), typed);
    await press(findByText('button', 'Unlock'));
    await waitForIdle(client);
}

afterEach(() => {
    view?.unmount();
    vi.clearAllMocks();
});

describe('unlocking a private folder', () => {
    it('names the folder and asks for the account password while no lock secret is set', async () => {
        await openPrompt(NO_SECRET);

        expect(dialog()?.textContent).toContain('Unlock "Taxes"');
        expect(dialog()?.textContent).toContain('Enter your account password to open this folder.');
        expect(field().getAttribute('aria-label')).toBe('Account password');
        expect(findByText('button', 'Forgot it?')).toBeUndefined();
        expect(document.activeElement).toBe(field());

        await submit('correct horse');
        await waitFor(() => expect(dialog()).toBeNull());

        expect(unlocks()).toEqual([sent('correct horse')]);
        expect(answered).toHaveBeenCalledWith(true);
    });

    it('takes a lock password in a masked field that no password manager reads as a login', async () => {
        await openPrompt(WITH_PASSWORD);

        expect(field().getAttribute('aria-label')).toBe('Lock password');
        expect(toSecretMarkup(field())).toEqual(LOCK_SECRET_MARKUP);
    });

    it.each([NO_SECRET, STOPPED_PIN])('takes the account password in a field that password managers fill', async (status) => {
        await openPrompt(status);

        expect(toSecretMarkup(field())).toEqual(ACCOUNT_PASSWORD_MARKUP);
    });

    it('sends a wrong password once and shows one error', async () => {
        await openPrompt(NO_SECRET);
        server.refusals = [{ status: 401, data: { error: 'invalid_credentials', message: 'Incorrect password' } }];

        await submit('wrong');
        await waitFor(() => expect(errors()).toEqual(['Incorrect password. Try again.']));

        expect(unlocks()).toEqual([sent('wrong')]);
        expect(server.refresh).not.toHaveBeenCalled();
        expect(server.logout).not.toHaveBeenCalled();
        expect(field().value).toBe('');
    });

    it('takes a PIN in a masked numeric field and sends it on the fourth digit', async () => {
        await openPrompt(WITH_PIN);

        expect(dialog()?.textContent).toContain('Enter your PIN.');
        expect(toSecretMarkup(field())).toEqual(LOCK_SECRET_MARKUP);
        expect(field().inputMode).toBe('numeric');
        expect(findByText('button', 'Unlock')).toBeUndefined();

        await enter('4a8');
        // Nothing is sent before the fourth digit, so nothing is pending; the drawn field is the positive sign that the typing was taken.
        await waitFor(() => expect(field().value).toBe('48'));

        expect(unlocks()).toEqual([]);

        await enter('4821');
        await waitFor(() => expect(answered).toHaveBeenCalledWith(true));

        expect(unlocks()).toEqual([sent('4821')]);
        expect(answered).toHaveBeenCalledWith(true);
    });

    it('counts a wrong PIN down in one request, without renewing or ending the session', async () => {
        await openPrompt(WITH_PIN);
        server.refusals = [toRefusal('pin', 7)];

        await enter('0000');
        await waitFor(() => expect(errors()).toEqual(['Incorrect PIN. 7 tries left.']));

        expect(unlocks()).toEqual([sent('0000')]);
        expect(field().value).toBe('');
        expect(document.activeElement).toBe(field());
        expect(server.refresh).not.toHaveBeenCalled();
        expect(server.logout).not.toHaveBeenCalled();
        expect(answered).not.toHaveBeenCalled();

        await enter('1');
        await waitFor(() => expect(field().value).toBe('1'));

        expect(errors()).toEqual([]);
    });

    it('asks for the lock password, sent with Unlock', async () => {
        await openPrompt(WITH_PASSWORD);
        server.refusals = [toRefusal('password', 1)];

        expect(dialog()?.textContent).toContain('Enter your lock password.');
        expect(field().getAttribute('aria-label')).toBe('Lock password');
        expect((findByText('button', 'Unlock') as HTMLButtonElement).disabled).toBe(true);

        await submit('loud-lantern');
        await waitFor(() => expect(errors()).toEqual(['Incorrect password. 1 try left.']));

        await submit('quiet-lantern');
        await waitFor(() => expect(answered).toHaveBeenCalledWith(true));

        expect(unlocks()).toEqual([sent('loud-lantern'), sent('quiet-lantern')]);
    });

    it('turns to the account password when the tries run out', async () => {
        await openPrompt(WITH_PIN);
        server.refusals = [toRefusal('account_password', null), toRefusal('account_password', null)];

        await enter('0000');
        await waitFor(() => expect(field().getAttribute('aria-label')).toBe('Account password'));

        expect(dialog()?.textContent).toContain('Too many wrong tries. Enter your account password.');
        expect(errors()).toEqual([]);

        await submit('not it');
        await waitFor(() => expect(errors()).toEqual(['Incorrect password. Try again.']));
    });

    it('opens on the stopped state as the status says', async () => {
        await openPrompt(STOPPED_PIN);

        expect(dialog()?.textContent).toContain('Too many wrong tries. Enter your account password.');
        expect(field().getAttribute('aria-label')).toBe('Account password');
        expect(findByText('button', 'Forgot it?')).toBeUndefined();
    });

    it('changes form when a refusal asks for something else', async () => {
        await openPrompt(WITH_PIN);
        server.refusals = [toRefusal('password', 6)];

        await enter('0000');
        await waitFor(() => expect(errors()).toEqual(['Incorrect password. 6 tries left.']));

        expect(dialog()?.textContent).toContain('Enter your lock password.');
        expect(field().getAttribute('aria-label')).toBe('Lock password');
    });

    it('asks for the kind set elsewhere, from a status fetched as it opens and without spending a try', async () => {
        await openPrompt(WITH_PASSWORD, WITH_PIN);

        expect(server.sent.map((request) => request.url)).toEqual(['/vault/status']);
        expect(field().getAttribute('aria-label')).toBe('Lock password');
    });

    it('shows no field until that status is in, and offers another go when it does not come', async () => {
        server = startVaultServer(WITH_PIN);

        const answerStatus = apiClient.defaults.adapter;
        let isDown = true;

        client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        client.setQueryData(vaultStatusQuery.queryKey, WITH_PIN, { updatedAt: LONG_AGO });

        apiClient.defaults.adapter = (config) => {
            if (isDown || typeof answerStatus !== 'function') return Promise.reject(new Error('offline'));

            return answerStatus(config);
        };

        view = mount(
            createElement(QueryClientProvider, { client }, createElement(VaultProvider, { onOpenLockSettings: openLockSettings }, createElement(AskToUnlock))),
        );
        await waitFor(() => expect(dialog()?.textContent).toContain('Could not check how this folder opens.'));

        expect(field()).toBeNull();

        isDown = false;
        await press(findByText('button', 'Try again'));
        await waitFor(() => expect(field()?.getAttribute('aria-label')).toBe('PIN'));
    });

    it('leads to the lock settings from "Forgot it?"', async () => {
        await openPrompt(WITH_PIN);

        await press(findByText('button', 'Forgot it?'));
        await waitFor(() => expect(dialog()).toBeNull());

        expect(openLockSettings).toHaveBeenCalledTimes(1);
        expect(answered).toHaveBeenCalledWith(false);
        expect(dialog()).toBeNull();
    });

    it.each(['Cancel', 'Escape'])('gives up on %s without sending anything', async (way) => {
        await openPrompt(WITH_PIN);

        if (way === 'Escape') await keyDown(field(), 'Escape');
        else await press(findByText('button', 'Cancel'));

        await waitFor(() => expect(dialog()).toBeNull());

        expect(answered).toHaveBeenCalledWith(false);
        expect(unlocks()).toEqual([]);
    });

    it('still renews an expired session and sends the request again', async () => {
        server = startVaultServer(WITH_PIN);
        server.refusals = [{ status: 401, data: { error: 'token_invalid' } }];

        await apiClient.post('/vault/unlock', {});

        expect(unlocks()).toHaveLength(2);
        expect(server.refresh).toHaveBeenCalledTimes(1);
    });
});
