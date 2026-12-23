import { phrase } from '../i18n/say.ts';
import { error, redirect, type RequestEvent } from '@sveltejs/kit';
import { canContribute, isSteward, type Viewer } from './access.ts';
import { CONFIRM_WINDOW } from './auth.ts';

export function requireMember(event: RequestEvent): Viewer {
	const { viewer } = event.locals;
	if (!viewer.memberId) redirect(303, `/signin?next=${encodeURIComponent(event.url.pathname)}`);
	return viewer;
}

export function requireSteward(event: RequestEvent, collectionId: string): Viewer {
	const viewer = requireMember(event);
	if (!isSteward(viewer, collectionId)) error(404, phrase('We could not find that.'));
	return viewer;
}

export function requireContributor(event: RequestEvent, collectionId: string): Viewer {
	const viewer = requireMember(event);
	if (!canContribute(viewer, collectionId)) error(404, phrase('We could not find that.'));
	return viewer;
}

export function requireOwner(event: RequestEvent): Viewer {
	const viewer = requireMember(event);
	if (!viewer.isOwner) error(404, phrase('We could not find that.'));
	return viewer;
}

/** Actions that cannot be undone need a fresh passkey touch. */
export function hasRecentConfirmation(event: RequestEvent): boolean {
	const at = event.locals.sessionVerifiedAt;
	return at !== null && Date.now() - at < CONFIRM_WINDOW;
}

export async function limitStrict(event: RequestEvent, scope: string) {
	const limiter = event.locals.env.RL_STRICT;
	if (!limiter) return;
	const { success } = await limiter.limit({ key: `${scope}:${event.getClientAddress()}` });
	if (!success) error(429, phrase('Too many tries. Wait a minute and try again.'));
}

export function text(form: FormData, key: string, max = 2000): string {
	const value = form.get(key);
	return typeof value === 'string' ? value.trim().slice(0, max) : '';
}
