import { phrase } from '#lib/i18n/say.ts';
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';

export const passkeysSupported = () => browserSupportsWebAuthn();

async function post<T>(url: string, body: unknown): Promise<T> {
	const response = await fetch(url, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body)
	});
	const data = (await response.json().catch(() => ({}))) as { message?: string };
	if (!response.ok) throw new Error(data.message ?? phrase('Something went wrong. Please try again.'));
	return data as T;
}

/** What a browser says about a passkey is written for programmers. These are the ones people meet. */
const PLAIN: Record<string, string> = {
	NotAllowedError: phrase('That was cancelled, or the time ran out. You can try again.'),
	AbortError: phrase('That was cancelled, or the time ran out. You can try again.'),
	InvalidStateError: phrase('This device already has a passkey for you here. Sign in with it, or use another device.'),
	SecurityError: phrase('Passkeys work only at the archive’s own address, and it has to begin with https.'),
	TypeError: phrase('The archive could not be reached. Check your connection and try again.')
};

function explain(error: unknown): Error {
	const name = (error as Error)?.name;
	// What the archive itself says is already in plain words.
	if (name === 'Error') return error as Error;
	return new Error(PLAIN[name] ?? phrase('This browser could not use a passkey. Open the page in Safari, Chrome, Edge or Firefox, and try again.'));
}

/** Runs one create-a-passkey round against `url`, with `body` sent on both steps. */
export async function createPasskey<T>(url: string, body: Record<string, unknown>): Promise<T> {
	try {
		const { options, challengeId } = await post<{ options: never; challengeId: string }>(url, {
			...body,
			step: 'options'
		});
		const response = await startRegistration({ optionsJSON: options });
		return await post<T>(url, { ...body, step: 'verify', challengeId, response });
	} catch (error) {
		throw explain(error);
	}
}

/** Signs in, or re-confirms the person who is already signed in. */
export async function usePasskey(purpose: 'signin' | 'confirm' = 'signin') {
	try {
		const { options, challengeId } = await post<{ options: never; challengeId: string }>('/auth/signin', {
			step: 'options',
			purpose
		});
		const response = await startAuthentication({ optionsJSON: options });
		return await post<{ ok: true }>('/auth/signin', { step: 'verify', purpose, challengeId, response });
	} catch (error) {
		throw explain(error);
	}
}
