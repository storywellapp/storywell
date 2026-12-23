import { fail } from '@sveltejs/kit';
import { sendTest } from '#lib/server/alerts.ts';
import { hasRecentConfirmation, limitStrict, requireOwner, text } from '#lib/server/guards.ts';
import { forgetMail, mailFor, saveMail } from '#lib/server/mail.ts';
import { cleanAddress } from '#lib/shared/mail.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	requireOwner(event);
	const { db, env } = event.locals;
	return { mail: await mailFor(db), cloudflare: Boolean(env.EMAIL), selfHosted: env.SELF_HOSTED === '1' };
};

export const actions: Actions = {
	save: async (event) => {
		const viewer = requireOwner(event);
		if (!hasRecentConfirmation(event)) return fail(403, { problem: 'Please confirm with your passkey.' });
		const form = await event.request.formData();
		const { env } = event.locals;
		const problem = await saveMail(env, viewer, env.PUBLIC_ORIGIN || event.url.origin, {
			way: text(form, 'way', 20),
			sender: text(form, 'sender', 200),
			host: text(form, 'host', 200),
			port: Number(text(form, 'port', 6) || 465),
			username: text(form, 'username', 200),
			password: text(form, 'password', 400)
		});
		return problem ? fail(400, { problem }) : { connected: true };
	},
	test: async (event) => {
		requireOwner(event);
		await limitStrict(event, 'mail');
		const to = cleanAddress(text(await event.request.formData(), 'to', 200));
		if (!to) return fail(400, { problem: 'That is not an email address. Write it like name@example.org.' });
		const sent = await sendTest(event.locals.env, to);
		return sent.ok ? { tested: `The email to ${to} is on its way. ${sent.answer}` } : fail(400, { problem: `The email was not sent. ${sent.reason}` });
	},
	forget: async (event) => {
		await forgetMail(event.locals.db, requireOwner(event));
		return { forgotten: true };
	}
};
