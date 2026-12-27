/**
 * Emails that tell a steward something is waiting. They hold what kind of thing
 * it is and how many there are, and never a name, a title or a word that
 * somebody wrote: an inbox is read on trains and forwarded by mistake.
 */
import { loadViewer, type Viewer } from './access.ts';
import { all, one, placeholders, run, sha256Hex } from './db.ts';
import { featureOn } from './features.ts';
import { UNREAD } from './gatherings.ts';
import { canSend, mailFor, sendLetter, type Sent } from './mail.ts';
import { seal, sealHolds } from './signed.ts';
import { loadSite } from './site.ts';
import { cleanAddress, type Letter } from '../shared/mail.ts';

const HOUR = 3600_000;
const CODE_LASTS = 30 * 60_000;
const CODE_TRIES = 5;

export type WaitingKind = 'removal' | 'rights' | 'about_me' | 'use' | 'shared' | 'correction' | 'access' | 'note' | 'deposit' | 'review';
/** What cannot wait for the next summary. */
export const URGENT: WaitingKind[] = ['removal', 'rights', 'about_me'];

/** One thing the Queue holds, by an id that names nobody. */
interface Waiting {
	thing: string;
	kind: WaitingKind;
	collection: string;
	/** Whoever sent it for review does not need to be told. */
	by: string | null;
}

const IN_REVIEW: [table: string, feature: Parameters<typeof featureOn>[1] | null][] = [
	['item', null],
	['finding_aid', null],
	['story', 'stories'],
	['gathering', 'gatherings'],
	['place', 'places'],
	['tour', 'places'],
	['exhibit', 'exhibits'],
	['translation', null]
];

/** What waits in the Queues of these collections: the same rows as the Desk's first page, without drafts. */
export async function waitingIn(db: D1Database, collections: string[]): Promise<Waiting[]> {
	if (!collections.length) return [];
	const here = `IN (${placeholders(collections)})`;
	const lists = await Promise.all([
		all<Waiting>(
			db,
			`SELECT 'request:' || id AS thing, CASE WHEN kind = 'correction' AND about_me = 1 THEN 'about_me' ELSE kind END AS kind, collection_id AS collection, NULL AS by FROM request WHERE status = 'open' AND collection_id ${here}`,
			collections
		),
		all<Waiting>(db, `SELECT 'deposit:' || id AS thing, 'deposit' AS kind, collection_id AS collection, NULL AS by FROM deposit WHERE status = 'received' AND collection_id ${here}`, collections),
		all<Waiting>(db, `SELECT 'field:' || id AS thing, 'review' AS kind, collection_id AS collection, asked_by AS by FROM field WHERE asked_at IS NOT NULL AND collection_id ${here}`, collections),
		all<Waiting>(db, `SELECT 'shared:' || contribution.id AS thing, 'shared' AS kind, gathering.collection_id AS collection, NULL AS by FROM ${UNREAD} AND gathering.collection_id ${here}`, collections),
		...IN_REVIEW.map(([table, feature]) =>
			all<Waiting>(
				db,
				`SELECT '${table}:' || id AS thing, 'review' AS kind, collection_id AS collection, submitted_by AS by FROM ${table} WHERE status = 'review' AND collection_id ${here}${feature ? ` AND ${featureOn(table, feature)}` : ''}`,
				collections
			)
		)
	]);
	return lists.flat();
}

const SAY: Record<WaitingKind, [one: string, many: string]> = {
	removal: ['1 request to take something down', '# requests to take something down'],
	rights: ['1 person who says something here belongs to them', '# people who say something here belongs to them'],
	about_me: ['1 correction from someone who says the record is about them or their family', '# corrections from people who say the record is about them or their family'],
	correction: ['1 correction', '# corrections'],
	access: ['1 person asking for access', '# people asking for access'],
	use: ['1 person asking to use something', '# people asking to use something'],
	shared: ['1 person who added something to a gathering', '# people who added something to a gathering'],
	note: ['1 note with something to add', '# notes with something to add'],
	deposit: ['1 deposit', '# deposits'],
	review: ['1 thing to review before it is published', '# things to review before they are published']
};
const KINDS = Object.keys(SAY) as WaitingKind[];
export const inWords = (things: Pick<Waiting, 'kind'>[]): string =>
	KINDS.flatMap((kind) => {
		const n = things.filter((one) => one.kind === kind).length;
		return n ? [SAY[kind][n === 1 ? 0 : 1].replace('#', String(n))] : [];
	}).join('\n');

/** One part for each collection, with the way into its Queue. A collection is named only if visitors see it too. */
function listed(things: Waiting[], names: Map<string, string>, address: string, tab = ''): Letter['parts'] {
	const collections = [...new Set(things.map((one) => one.collection))];
	return collections.flatMap((id) => {
		const name = names.get(id);
		const words = inWords(things.filter((one) => one.collection === id));
		return [collections.length > 1 && name ? `${name}\n${words}` : words, { label: 'Open the Queue', href: `${address}/desk?c=${encodeURIComponent(id)}${tab}` }];
	});
}

interface ChoiceRow {
	member_id: string;
	address: string;
	urgent: number;
	daily: number;
	owed: number;
	new_address: string;
	code_hash: string | null;
	code_until: number | null;
	code_tries: number;
	code_sent_at: number | null;
	trouble: string;
	trouble_at: number | null;
}

/** Where the links in an email lead. */
const homeOf = async (env: Env) => (env.PUBLIC_ORIGIN || (await mailFor(env.DB))?.address || '').replace(/\/+$/, '');

/** Sends whatever is due. Safe to call at any time: nobody is told of the same thing twice. */
export async function sendAlerts(env: Env, { daily }: { daily: boolean }): Promise<void> {
	const db = env.DB;
	if (daily) await run(db, "UPDATE alert_choice SET owed = 1 WHERE daily = 1 AND address != ''");
	const people = await all<ChoiceRow>(db, "SELECT * FROM alert_choice WHERE address != '' AND (urgent = 1 OR owed = 1)");
	if (!people.length || !(await canSend(db))) return;
	const [site, address] = [await loadSite(db), await homeOf(env)];
	const names = new Map((await all<{ id: string; title: string }>(db, 'SELECT id, title FROM collection WHERE listed = 1')).map(({ id, title }) => [id, title]));
	const now = Date.now();

	for (const person of people) {
		// Someone who is no longer a steward anywhere, or whose account is closed, hears nothing more.
		const viewer = await loadViewer(db, person.member_id);
		if (!viewer?.steward.length) continue;
		const waiting = await waitingIn(db, viewer.steward);
		if (daily) {
			// What has been dealt with is forgotten, so that it counts as new if it ever comes back.
			await run(db, 'DELETE FROM alert_sent WHERE member_id = ? AND thing NOT IN (SELECT value FROM json_each(?))', [person.member_id, JSON.stringify(waiting.map((one) => one.thing))]);
		}
		// Only a program that was stopped in the middle leaves a claim this old.
		await run(db, 'DELETE FROM alert_sent WHERE member_id = ? AND sent_at IS NULL AND claimed_at < ?', [person.member_id, now - HOUR]);

		const stop = `${address}/alerts/stop?t=${await stopToken(db, person)}`;
		const foot: Letter['foot'] = [
			'This email leaves out names, titles and what people wrote. Sign in to read them.',
			{ label: 'Choose which emails you get', href: `${address}/account#alerts` },
			{ label: 'Stop these emails', href: stop }
		];

		if (person.urgent) {
			const claimed = await claim(db, person.member_id, waiting.filter((one) => URGENT.includes(one.kind)), now);
			if (claimed.length) {
				const letter: Letter = {
					subject: `${site.name}: ${claimed.length === 1 ? 'a request that should not wait' : `${claimed.length} requests that should not wait`}`,
					parts: [`This came in at ${site.name}.`, ...listed(claimed, names, address, '&tab=requests')],
					foot
				};
				await settle(db, person.member_id, claimed, await sendLetter(env, site.name, person.address, letter, stop));
			}
		}
		if (person.owed) {
			const claimed = await claim(db, person.member_id, waiting.filter((one) => one.by !== person.member_id), now);
			if (claimed.length) {
				const letter: Letter = {
					subject: `${site.name}: ${waiting.length} ${waiting.length === 1 ? 'thing is' : 'things are'} waiting`,
					parts: [`This is waiting at ${site.name}. ${claimed.length === waiting.length ? 'All of it is' : `${claimed.length} of ${waiting.length} ${claimed.length === 1 ? 'is' : 'are'}`} new since your last email.`, ...listed(waiting, names, address)],
					foot
				};
				const sent = await sendLetter(env, site.name, person.address, letter, stop);
				await settle(db, person.member_id, claimed, sent);
				// It is still owed, so the next hour tries again.
				if (!sent.ok) continue;
			}
			await run(db, 'UPDATE alert_choice SET owed = 0 WHERE member_id = ?', [person.member_id]);
		}
	}
}

/** Takes the things nobody has told this person about. Two runs at once cannot both take one. */
async function claim(db: D1Database, memberId: string, things: Waiting[], now: number): Promise<Waiting[]> {
	if (!things.length) return [];
	const taken = await all<{ thing: string }>(
		db,
		'INSERT INTO alert_sent (member_id, thing, claimed_at) SELECT ?, value, ? FROM json_each(?) WHERE true ON CONFLICT DO NOTHING RETURNING thing',
		[memberId, now, JSON.stringify(things.map((one) => one.thing))]
	);
	const mine = new Set(taken.map((row) => row.thing));
	return things.filter((one) => mine.has(one.thing));
}

async function settle(db: D1Database, memberId: string, things: Waiting[], sent: Sent) {
	const list = JSON.stringify(things.map((one) => one.thing));
	if (sent.ok) await run(db, 'UPDATE alert_sent SET sent_at = ? WHERE member_id = ? AND thing IN (SELECT value FROM json_each(?))', [Date.now(), memberId, list]);
	else await run(db, 'DELETE FROM alert_sent WHERE member_id = ? AND sent_at IS NULL AND thing IN (SELECT value FROM json_each(?))', [memberId, list]);
	await run(db, 'UPDATE alert_choice SET trouble = ?, trouble_at = ? WHERE member_id = ?', [sent.ok ? '' : sent.reason, sent.ok ? null : Date.now(), memberId]);
}

/** Goes to whoever pressed the button, and brings back the real answer. */
export async function sendTest(env: Env, to: string): Promise<Sent> {
	const site = await loadSite(env.DB);
	return sendLetter(env, site.name, to, {
		subject: `Test from ${site.name}`,
		parts: [`This is a test from ${site.name}. Email alerts can reach this address.`],
		foot: ['Somebody pressed “Send me a test” to get this email. Nothing else follows from it.']
	});
}

// ---------------------------------------------------------------------------
// What one person chooses

const choiceOf = (db: D1Database, memberId: string) => one<ChoiceRow>(db, 'SELECT * FROM alert_choice WHERE member_id = ?', [memberId]);

/** For that person's own account page, and no other. Null for someone who has no Queue to hear about. */
export async function alertsFor(db: D1Database, viewer: Viewer) {
	if (!viewer.memberId || !viewer.steward.length) return null;
	const [row, ready] = await Promise.all([choiceOf(db, viewer.memberId), canSend(db)]);
	return {
		ready,
		address: row?.address ?? '',
		urgent: row?.urgent === 1,
		daily: row?.daily === 1,
		asked: row?.new_address && (row.code_until ?? 0) > Date.now() ? row.new_address : '',
		trouble: row?.trouble ?? '',
		troubleAt: row?.trouble_at ?? null
	};
}

/** Sends a code to an address. Until it is typed in, that address gets nothing else. */
export async function askAddress(env: Env, viewer: Viewer, typed: string, choice: { urgent: boolean; daily: boolean }): Promise<string | null> {
	const db = env.DB;
	const address = cleanAddress(typed);
	if (!address) return 'That is not an email address. Write it like name@example.org.';
	const row = await choiceOf(db, viewer.memberId!);
	if (row?.code_sent_at && Date.now() - row.code_sent_at < 60_000) return 'A code went out less than a minute ago. Wait a moment before you ask for another.';
	const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');
	const now = Date.now();
	await run(
		db,
		`INSERT INTO alert_choice (member_id, new_address, code_hash, code_until, code_tries, code_sent_at, urgent, daily) VALUES (?, ?, ?, ?, 0, ?, ?, ?)
		 ON CONFLICT (member_id) DO UPDATE SET new_address = excluded.new_address, code_hash = excluded.code_hash, code_until = excluded.code_until, code_tries = 0, code_sent_at = excluded.code_sent_at,
			urgent = CASE WHEN alert_choice.address = '' THEN excluded.urgent ELSE alert_choice.urgent END, daily = CASE WHEN alert_choice.address = '' THEN excluded.daily ELSE alert_choice.daily END`,
		[viewer.memberId, address, await sha256Hex(`${viewer.memberId}:${code}`), now + CODE_LASTS, now, choice.urgent ? 1 : 0, choice.daily ? 1 : 0]
	);
	const site = await loadSite(db);
	const sent = await sendLetter(env, site.name, address, {
		subject: `${code} is your code for ${site.name}`,
		parts: [`Your code is ${code}`, `Type it on your account page at ${site.name}. It works for 30 minutes. After that, this address can get alerts for stewards.`],
		foot: ['If you did not ask for this, do nothing. No more emails will come.']
	});
	if (sent.ok) return null;
	await run(db, "UPDATE alert_choice SET new_address = '', code_hash = NULL, code_until = NULL, code_sent_at = NULL WHERE member_id = ?", [viewer.memberId]);
	return `The code could not be sent. ${sent.reason}`;
}

export async function confirmAddress(db: D1Database, viewer: Viewer, typed: string): Promise<string | null> {
	const id = viewer.memberId!;
	// Counted before it is looked at, so that many tries at once are still five.
	const row = await one<ChoiceRow>(db, 'UPDATE alert_choice SET code_tries = code_tries + 1 WHERE member_id = ? AND code_hash IS NOT NULL RETURNING *', [id]);
	if (!row || (row.code_until ?? 0) < Date.now() || row.code_tries > CODE_TRIES) return 'That code no longer works. Ask for a new one.';
	if ((await sha256Hex(`${id}:${typed.replace(/\D/g, '')}`)) !== row.code_hash) return 'That is not the code in the email. Look again.';
	await run(db, "UPDATE alert_choice SET address = new_address, new_address = '', code_hash = NULL, code_until = NULL, code_tries = 0, trouble = '', trouble_at = NULL WHERE member_id = ?", [id]);
	return null;
}

export const chooseAlerts = (db: D1Database, viewer: Viewer, choice: { urgent: boolean; daily: boolean }) =>
	run(db, "UPDATE alert_choice SET urgent = ?1, daily = ?2, owed = CASE WHEN ?2 = 1 THEN owed ELSE 0 END, trouble = '', trouble_at = NULL WHERE member_id = ?3", [choice.urgent ? 1 : 0, choice.daily ? 1 : 0, viewer.memberId]);

/** The address goes, and with it every link in an old email. */
export const forgetAddress = (db: D1Database, viewer: Viewer) => run(db, 'DELETE FROM alert_choice WHERE member_id = ?', [viewer.memberId]);

// ---------------------------------------------------------------------------
// The link that stops them without signing in

const stopWords = (person: Pick<ChoiceRow, 'member_id' | 'address'>) => `stop:${person.member_id}:${person.address}`;
const stopToken = async (db: D1Database, person: Pick<ChoiceRow, 'member_id' | 'address'>) => `${person.member_id}.${await seal(db, 'alert_key', stopWords(person))}`;

async function fromToken(db: D1Database, token: string): Promise<ChoiceRow | null> {
	const [id, mark] = token.split('.');
	const row = id && mark ? await choiceOf(db, id) : null;
	return row?.address && (await sealHolds(db, 'alert_key', stopWords(row), mark)) ? row : null;
}
export const stopLinkWorks = async (db: D1Database, token: string) => (await fromToken(db, token)) !== null;

export async function stopAlerts(db: D1Database, token: string): Promise<boolean> {
	const row = await fromToken(db, token);
	if (row) await run(db, 'UPDATE alert_choice SET urgent = 0, daily = 0, owed = 0 WHERE member_id = ?', [row.member_id]);
	return row !== null;
}
