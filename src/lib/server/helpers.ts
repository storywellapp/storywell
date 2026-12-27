import { error } from '@sveltejs/kit';
import { makerIsSteward, type Viewer } from './access.ts';
import { record } from './audit.ts';
import { closeBox, openBox } from './box.ts';
import { all, newId, one, run, stmt } from './db.ts';
import { requireFeature } from './features.ts';
import { askCloudflare, askService, CLOUDFLARE_MODEL, CLOUDFLARE_SECOND, HelpError, knownAddress, tryService, type Ask, type Service, type Trouble } from './helper-calls.ts';
import type { DepositTerms } from './deposits.ts';
import { loadInterview, readTerms } from './interviews.ts';
import { sendBackForReview, setSubjects, updateItem, type ItemRow } from './items.ts';
import { reopenFor, type ReviewedRow } from './review.ts';
import { loadScans, saveWords, type ScanRow } from './scans.ts';
import { dateSort } from '../shared/dates.ts';
import {
	checkSuggestions,
	compareReadings,
	DESCRIBE_PROMPT,
	isModelName,
	LARGEST_PICTURE,
	leaves,
	MONTHLY_PAGES,
	plainDescription,
	READ_PROMPT,
	serviceName,
	SERVICES,
	SUGGEST_PROMPT,
	SUGGEST_SHAPE,
	tidyPage,
	type Engine,
	type Job,
	type Mark,
	type Suggestion
} from '../shared/helpers.ts';
import { normalizeName, phonetic } from '../shared/names.ts';
import { numberPages } from '../shared/pages.ts';
import { findLocation, LOCATION, readerFor } from '../shared/photo.ts';
import { READING_MODEL } from '../shared/reading-model.ts';
import { readEndpoint } from '../shared/storage.ts';

/**
 * Help from software: what is switched on, what an item allows, how much has been
 * used, and the drafts. A draft lives in `helper_draft` or `helper_suggestion`,
 * which no public page, search or copy reads. It reaches the record only when a
 * person accepts it, through the same functions as anything a person types.
 */

// ------------------------------------------------------------------ settings

export interface Help {
	read: Engine;
	describe: Engine;
	suggest: Engine;
	/** Picks answers: where a column goes, and which sentences may be private. */
	decide: Engine;
	/** Drafts translations of the archive's own words. */
	translate: Engine;
	/** Whether private details are looked for as soon as a steward opens an item to approve it. */
	onReview: boolean;
	limit: number;
	used: number;
	/** The address of the program on the organization's own computer, or empty. */
	own: string;
	/** Whether this installation has Workers AI. */
	cloudflare: boolean;
	/** Everything a page may know about the service. The key is never among it. */
	service: { company: string; name: string; address: string; model: string; second_model: string; created_at: number; stopped: boolean } | null;
}

const monthNow = () => new Date().toISOString().slice(0, 7);

export async function helpFor(db: D1Database, env: Env, collectionId: string): Promise<Help> {
	const [set, service, use] = await Promise.all([
		one<{ read_by: Engine; describe_by: Engine; suggest_by: Engine; decide_by: Engine; translate_by: Engine; decide_address: string; decide_on_review: number; monthly_pages: number }>(db, 'SELECT read_by, describe_by, suggest_by, decide_by, translate_by, decide_address, decide_on_review, monthly_pages FROM helper WHERE collection_id = ?', [collectionId]),
		one<{ company: string; address: string; model: string; second_model: string; created_at: number; trusted: number }>(db, `SELECT company, address, model, second_model, created_at, ${makerIsSteward('helper_service')} AS trusted FROM helper_service WHERE collection_id = ?`, [collectionId]),
		one<{ pages: number }>(db, 'SELECT pages FROM helper_use WHERE collection_id = ? AND month = ?', [collectionId, monthNow()])
	]);
	// Only an archive on a computer of its own can reach a program there.
	const own = env.SELF_HOSTED === '1' ? (set?.decide_address ?? '') : '';
	const there = (engine: Engine | undefined): Engine => (!engine || (engine === 'cloudflare' && !env.AI) || (engine === 'own' && !own) || (engine === 'service' && !service?.trusted) ? '' : engine);
	return {
		read: there(set?.read_by),
		describe: there(set?.describe_by),
		suggest: there(set?.suggest_by),
		decide: there(set?.decide_by),
		translate: there(set?.translate_by),
		onReview: set?.decide_on_review === 1,
		own,
		limit: set?.monthly_pages ?? MONTHLY_PAGES,
		used: use?.pages ?? 0,
		cloudflare: Boolean(env.AI),
		service: service ? { company: service.company, address: service.address, model: service.model, second_model: service.second_model, created_at: service.created_at, name: serviceName(service.company, service.address), stopped: !service.trusted } : null
	};
}

/** Who a picture or a text would go to, by the name people know. */
export const engineName = (help: Help, engine: Engine) => (engine === 'service' ? (help.service?.name ?? '') : engine === 'cloudflare' ? 'Cloudflare' : engine === 'browser' ? 'this browser' : engine === 'own' ? 'your own computer' : '');

export interface HelpInput {
	read: string;
	describe: string;
	suggest: string;
	decide: string;
	translate: string;
	onReview: boolean;
	limit: number;
}

export async function saveHelp(db: D1Database, env: Env, viewer: Viewer, collectionId: string, input: HelpInput): Promise<string | null> {
	const help = await helpFor(db, env, collectionId);
	const may = (engine: string, job: Job) => engine === '' || (engine === 'browser' && job === 'read') || (engine === 'cloudflare' && help.cloudflare) || (engine === 'own' && job === 'decide' && help.own !== '') || (engine === 'service' && job !== 'decide' && help.service !== null && !help.service.stopped);
	if (!may(input.read, 'read') || !may(input.describe, 'describe') || !may(input.suggest, 'suggest') || !may(input.decide, 'decide') || !may(input.translate, 'translate')) return 'That choice is not set up here yet.';
	if (!Number.isInteger(input.limit) || input.limit < 0 || input.limit > 100_000) return 'The number of pages a month must be a whole number, up to 100,000.';
	await run(
		db,
		`INSERT INTO helper (collection_id, read_by, describe_by, suggest_by, decide_by, translate_by, decide_on_review, monthly_pages) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT (collection_id) DO UPDATE SET read_by = excluded.read_by, describe_by = excluded.describe_by, suggest_by = excluded.suggest_by,
			decide_by = excluded.decide_by, translate_by = excluded.translate_by, decide_on_review = excluded.decide_on_review, monthly_pages = excluded.monthly_pages`,
		[collectionId, input.read, input.describe, input.suggest, input.decide, input.translate, input.onReview && input.decide ? 1 : 0, input.limit]
	);
	const said = (engine: string) => engineName(help, engine as Engine) || 'off';
	await record(db, {
		actor: viewer,
		action: 'collection.software_help_set',
		targetType: 'collection',
		targetId: collectionId,
		collectionId,
		detail: { read: said(input.read), describe: said(input.describe), suggest: said(input.suggest), decide: said(input.decide), translate: said(input.translate), pages_a_month: input.limit }
	});
	return null;
}

const purpose = (collectionId: string) => `reading service of ${collectionId}`;

export interface ServiceInput {
	company: string;
	address: string;
	model: string;
	second: string;
	key: string;
}

const TRIED: Partial<Record<Trouble, string>> = {
	key: 'did not accept that key. Copy it again, all of it.',
	used_up: 'says this account has no credit left.',
	address: 'sent the request somewhere else. Check the address.',
	busy: 'could not be reached. Check the address, or try again in a minute.'
};

/** Tries it first: the model has to read a word in a small picture. Nothing is kept unless it can. */
export async function saveService(env: Env, viewer: Viewer, collectionId: string, input: ServiceInput): Promise<string | null> {
	if (!SERVICES.some((one) => one.key === input.company)) return 'Choose a service.';
	let address = knownAddress(input.company);
	if (input.company === 'other') {
		const read = readEndpoint(input.address.replace(/\/chat\/completions\/?$/, ''), env.SELF_HOSTED === '1');
		if ('problem' in read) return /https/.test(read.problem) ? 'The address must start with https. Only an archive on a computer of your own can use one without it.' : 'That is not a web address. It often ends in /v1.';
		address = read.endpoint;
	} else if (!input.key) return 'Paste the key.';
	const models = [input.model, input.second].filter(Boolean);
	if (!input.model || !models.every(isModelName)) return 'Type the name of the model as the service writes it, without spaces.';
	const name = serviceName(input.company, address);
	for (const model of models) {
		try {
			if (!(await tryService({ company: input.company, address, model, key: input.key }))) return `${model} answered, but it could not read a word in a picture. Choose a model that takes pictures.`;
		} catch (problem) {
			if (!(problem instanceof HelpError)) throw problem;
			if (problem.trouble === 'key' && input.company === 'anthropic') return `${name} ${TRIED.key} If it still does not work, make a new key there and choose a workspace for it.`;
			return `${name} ${TRIED[problem.trouble] ?? `did not give a useful answer with ${model}. Check the name of the model, and that it takes pictures.`}`;
		}
	}
	await run(
		env.DB,
		`INSERT INTO helper_service (collection_id, company, address, model, second_model, key_box, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT (collection_id) DO UPDATE SET company = excluded.company, address = excluded.address, model = excluded.model,
			second_model = excluded.second_model, key_box = excluded.key_box, created_by = excluded.created_by, created_at = excluded.created_at`,
		[collectionId, input.company, address, input.model, input.second, await closeBox(env, purpose(collectionId), input.key), viewer.memberId, Date.now()]
	);
	await record(env.DB, { actor: viewer, action: 'collection.software_key_saved', targetType: 'collection', targetId: collectionId, collectionId, detail: { service: name, models } });
	return null;
}

/** Whatever used the key is off again. */
export async function forgetService(db: D1Database, viewer: Viewer, collectionId: string) {
	await db.batch([
		stmt(db, 'DELETE FROM helper_service WHERE collection_id = ?', [collectionId]),
		...['read_by', 'describe_by', 'suggest_by', 'translate_by'].map((job) => stmt(db, `UPDATE helper SET ${job} = '' WHERE collection_id = ? AND ${job} = 'service'`, [collectionId]))
	]);
	await record(db, { actor: viewer, action: 'collection.software_key_removed', targetType: 'collection', targetId: collectionId, collectionId });
}

// -------------------------------------------------------- what an item allows

/** Why this may not be done with this item, in words, or null when it may. */
export async function whyNot(db: D1Database, item: ItemRow, engine: Engine, job: Job, steward: boolean): Promise<string | null> {
	if (!engine) return 'Help from software is off for this. A steward can turn it on in Settings.';
	if (item.status === 'withdrawn') return 'This item was withdrawn.';
	if (item.deposit_id) {
		const deposit = await one<{ terms: string }>(db, 'SELECT terms FROM deposit WHERE id = ?', [item.deposit_id]);
		const terms = JSON.parse(deposit?.terms ?? '{}') as Partial<DepositTerms>;
		if (item.ai_allowed !== 1) {
			if (!terms.own_computer) return 'The person who gave this did not agree to AI tools, so software leaves it alone.';
			if (engine !== 'browser' && engine !== 'own') return `The person who gave this did not agree to AI services, so it is not sent to one.${job === 'read' ? ' The reader that runs in your own browser may be used. A steward can choose it in Settings.' : ''}`;
		}
		if (job === 'read' && !terms.allow_search) return 'The person who gave this did not agree to make its text searchable.';
	}
	const interview = await loadInterview(db, item.id);
	if (interview) {
		const answer = readTerms(interview.terms).machine_transcript;
		if (answer === false) return 'The narrator said no to software, so software leaves this interview alone.';
		if ((engine === 'cloudflare' || engine === 'own') && answer !== true) return 'The narrator has not said yes to software, so nothing was sent.';
		if (engine === 'service') return 'Narrators are asked about Cloudflare and nobody else, so nothing from an interview goes to another service.';
	}
	if (!steward && engine !== 'browser') return 'Only stewards can ask for this.';
	return null;
}

/** Anything short of open to everyone is asked about each time before it goes to a service. */
export const needsAsking = (item: Pick<ItemRow, 'record_access' | 'file_access' | 'sealed_until' | 'open_until'>) =>
	item.record_access !== 'public' || item.file_access !== 'public' || Boolean(item.sealed_until && item.sealed_until > Date.now()) || (item.open_until !== null && item.open_until <= Date.now());

/** What a page needs to know to offer one kind of help with one item. */
export async function offer(db: D1Database, help: Help, item: ItemRow, job: Job, steward: boolean) {
	const engine = help[job];
	return { engine, name: engineName(help, engine), asks: leaves(engine) && needsAsking(item), refused: engine ? await whyNot(db, item, engine, job, steward) : null, left: engine === 'own' ? Infinity : Math.max(0, help.limit - help.used) };
}
export type Offer = Awaited<ReturnType<typeof offer>>;

export interface Working {
	env: Env;
	viewer: Viewer;
	item: ItemRow;
	steward: boolean;
}

/** Reads every switch again. `sure` is the name of the service a person has just said yes to. */
export async function mustBeAllowed({ env, item, steward }: Working, job: Job, sure: string, from: 'browser' | 'server'): Promise<Allowed> {
	const help = await helpFor(env.DB, env, item.collection_id);
	const engine = help[job];
	const no = await whyNot(env.DB, item, engine, job, steward);
	if (no) error(403, no);
	if ((engine === 'browser') !== (from === 'browser')) error(409, 'The settings changed in the meantime. Open the page again.');
	const name = engineName(help, engine);
	if (from === 'server' && leaves(engine) && needsAsking(item) && sure !== name) error(409, `This item is not open to everyone. Say yes first if it may go to ${name}.`);
	return { help, engine, name };
}

// ---------------------------------------------------------------- how much

/** Counts pages before they are sent, so that two tabs cannot pass the limit together. */
async function reserve(db: D1Database, collectionId: string, pages: number, limit: number): Promise<() => Promise<unknown>> {
	const month = monthNow();
	const counted = await one(
		db,
		`INSERT INTO helper_use (collection_id, month, pages) SELECT ?1, ?2, ?3 WHERE ?3 <= ?4
		 ON CONFLICT (collection_id, month) DO UPDATE SET pages = pages + excluded.pages WHERE pages + excluded.pages <= ?4 RETURNING pages`,
		[collectionId, month, pages, limit]
	);
	if (!counted) error(429, `This collection may send ${limit} pages a month, and they are used up. A steward can change the number in Settings, under Help from software.`);
	return () => run(db, 'UPDATE helper_use SET pages = MAX(0, pages - ?) WHERE collection_id = ? AND month = ?', [pages, collectionId, month]);
}

const SAID: Record<Trouble, [status: number, words: (name: string) => string]> = {
	missing: [502, () => 'This installation is not connected to Cloudflare’s models.'],
	used_up: [429, (name) => `${name} says the allowance or the credit is used up. Try again tomorrow, or look at your account there.`],
	busy: [503, (name) => `${name} did not answer. Wait a minute and try again.`],
	key: [502, (name) => `${name} did not accept the key. Put in a new one in Settings, under Help from software.`],
	address: [502, (name) => `${name} sent the request somewhere else, so it was stopped. Check the address in Settings.`],
	model: [502, (name) => `${name} turned the request down. The model may be gone, or it may not take pictures. Check it in Settings, under Help from software.`],
	declined: [422, (name) => `${name} would not do this one.`],
	short: [422, () => 'The answer was cut short, so it was not kept. There may be too much on the page.'],
	strange: [422, (name) => `${name} sent back something that was no use, so it was not kept.`],
	room: [502, (name) => `${name} turned the request down, because it was too long.`]
};

/** The same for a program on the organization's own computer, where the cure is in their hands. */
const OWN_SAID: Partial<typeof SAID> = {
	busy: [503, () => 'The program on your own computer did not answer. Check that it is running, then try again.'],
	address: [502, () => 'Your own computer sent the request somewhere else, so it was stopped. Check the address in Settings, under Help from software.'],
	model: [502, () => 'The program on your own computer cannot do this. Start it with the command in Settings, under Help from software.'],
	room: [502, () => 'The program on your own computer was started with too little room. Use the whole command in Settings, under Help from software.']
};

interface Reader {
	model: string;
	ask(ask: Ask): Promise<string>;
}

export async function readersFor(env: Env, collectionId: string, engine: Engine): Promise<Reader[]> {
	if (engine === 'cloudflare') return [CLOUDFLARE_MODEL, CLOUDFLARE_SECOND].map((model) => ({ model, ask: (ask) => askCloudflare(env, model, ask) }));
	const row = await one<Omit<Service, 'key'> & { second_model: string; key_box: string }>(env.DB, `SELECT company, address, model, second_model, key_box FROM helper_service WHERE collection_id = ? AND ${makerIsSteward('helper_service')}`, [collectionId]);
	const key = row && (await openBox(env, purpose(collectionId), row.key_box));
	if (!row || key === null) error(502, 'The saved key cannot be opened, because this archive’s setup key has changed. Put it in again in Settings, under Help from software.');
	return [row.model, row.second_model].filter(Boolean).map((model) => ({ model, ask: (ask) => askService({ company: row.company, address: row.address, model, key }, ask) }));
}

export interface Allowed {
	help: Help;
	engine: Engine;
	name: string;
}

async function withReaders<T>(env: Env, collectionId: string, allowed: Allowed, pages: number, work: (readers: Reader[]) => Promise<T>): Promise<T> {
	const readers = await readersFor(env, collectionId, allowed.engine);
	return counted(env.DB, collectionId, allowed, pages, () => work(readers));
}

/** Counts, asks, and gives the count back if the service never did the work. A computer of their own is not counted. */
export async function counted<T>(db: D1Database, collectionId: string, { help, engine, name }: Allowed, pages: number, work: () => Promise<T>): Promise<T> {
	const giveBack = engine === 'own' ? async () => {} : await reserve(db, collectionId, pages, help.limit);
	try {
		return await work();
	} catch (problem) {
		if (!(problem instanceof HelpError)) throw problem;
		if (!problem.counts) await giveBack();
		const [status, words] = (engine === 'own' && OWN_SAID[problem.trouble]) || SAID[problem.trouble];
		error(status, words(name));
	}
}

/** The picture a browser sends: a JPEG drawn afresh, so it says nothing about where or by whom it was made. */
export async function pictureFrom(request: Request): Promise<Uint8Array> {
	if (Number(request.headers.get('content-length') ?? 0) > LARGEST_PICTURE) error(413, 'That picture is too large.');
	const bytes = new Uint8Array(await request.arrayBuffer());
	if (bytes.length > LARGEST_PICTURE) error(413, 'That picture is too large.');
	if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) error(400, 'That is not a JPEG picture.');
	if ((await findLocation(readerFor(new Blob([bytes])), bytes.length)) !== LOCATION.none) error(422, 'That picture still carries the place where it was taken.');
	return bytes;
}

// ------------------------------------------------------------------- drafts

export interface PageDraft {
	page: number;
	body: string;
	/** Null when only one model read the page. */
	marks: Mark[] | null;
	engine: string;
	model: string;
}

const TYPED = `EXISTS (SELECT 1 FROM passage WHERE passage.file_id = helper_draft.file_id AND passage.page = helper_draft.page AND passage.source = 'typed')`;
/** A depositor's no also hides what was drafted before it. */
const STILL_ALLOWED = '(item.deposit_id IS NULL OR item.ai_allowed = 1)';
/** Whether the depositor was told that software on the archive's own computers may still be used after a no. */
const OWN_COMPUTER = "COALESCE((SELECT json_extract(deposit.terms, '$.own_computer') FROM deposit WHERE deposit.id = item.deposit_id), 0) = 1";
const DRAFT_ALLOWED = `(${STILL_ALLOWED} OR (helper_draft.engine = 'browser' AND ${OWN_COMPUTER}))`;

interface DraftRow extends Omit<PageDraft, 'marks'> {
	file_id: string;
	marks: string | null;
}
const opened = ({ marks, ...row }: DraftRow) => ({ ...row, marks: marks === null ? null : (JSON.parse(marks) as Mark[]) });

/** Drafts of one item that still wait for a person. Only the Desk may ask for them. */
export const draftsOf = async (db: D1Database, itemId: string, job: 'read' | 'describe') =>
	(
		await all<DraftRow>(
			db,
			`SELECT helper_draft.file_id, helper_draft.page, helper_draft.body, helper_draft.marks, helper_draft.engine, helper_draft.model
			 FROM helper_draft JOIN file ON file.id = helper_draft.file_id JOIN item ON item.id = file.item_id
			 WHERE file.item_id = ? AND helper_draft.job = ? AND ${DRAFT_ALLOWED} AND (helper_draft.job = 'describe' OR NOT ${TYPED})
			 ORDER BY file.sort, helper_draft.page`,
			[itemId, job]
		)
	).map(opened);

/** Items with handwriting drafts that nobody has checked. */
export const listDrafts = (db: D1Database, collectionId: string) =>
	all<{ id: string; accession: string; title: string; pages: number }>(
		db,
		`SELECT item.id, item.accession, item.title, COUNT(*) AS pages FROM helper_draft JOIN file ON file.id = helper_draft.file_id JOIN item ON item.id = file.item_id
		 WHERE item.collection_id = ? AND item.status != 'withdrawn' AND helper_draft.job = 'read' AND helper_draft.body != '' AND ${DRAFT_ALLOWED} AND NOT ${TYPED}
		 GROUP BY item.id ORDER BY item.accession LIMIT 500`,
		[collectionId]
	);

/** For a list of scans: how many pages have a draft, which need a question, and which are left alone. */
export async function aboutScans(db: D1Database, collectionId: string, fileIds: string[], engine: Engine) {
	const rows = await all<{ id: string; drafted: number; asks: number; refused: number }>(
		db,
		`SELECT file.id, (SELECT COUNT(*) FROM helper_draft WHERE helper_draft.file_id = file.id AND helper_draft.job = 'read') AS drafted,
			(item.record_access != 'public' OR item.file_access != 'public' OR COALESCE(item.sealed_until, 0) > ?1 OR item.open_until <= ?1) AS asks,
			(NOT (${STILL_ALLOWED}${engine === 'browser' ? ` OR ${OWN_COMPUTER}` : ''}) OR (?2 != 'browser' AND EXISTS (SELECT 1 FROM interview WHERE interview.item_id = item.id))) AS refused
		 FROM file JOIN item ON item.id = file.item_id WHERE item.collection_id = ?3 AND file.id IN (SELECT value FROM json_each(?4))`,
		[Date.now(), engine, collectionId, JSON.stringify(fileIds)]
	);
	return new Map(rows.map((row) => [row.id, { drafted: row.drafted, asks: engine !== 'browser' && row.asks === 1, refused: row.refused === 1 }]));
}

/** Pages of a scan that have words or a draft, so that a long job goes on where it stopped. */
export const pagesDone = async (db: D1Database, fileId: string) =>
	(await all<{ page: number }>(db, "SELECT page FROM passage WHERE file_id = ?1 UNION SELECT page FROM helper_draft WHERE file_id = ?1 AND job = 'read' ORDER BY page", [fileId])).map((row) => row.page);

async function keepDraft(working: Working, file: ScanRow, job: 'read' | 'describe', draft: PageDraft, name: string) {
	const { env, viewer, steward } = working;
	const db = env.DB;
	// A model can take a minute. Someone may have said no, or withdrawn the item, in the meantime.
	const item = await one<ItemRow>(db, 'SELECT * FROM item WHERE id = ?', [working.item.id]);
	const help = await helpFor(db, env, working.item.collection_id);
	const no = !item ? 'We could not find that.' : await whyNot(db, item, help[job], job, steward);
	if (no) error(403, no);
	await run(
		db,
		`INSERT INTO helper_draft (file_id, page, job, body, marks, engine, model, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT (file_id, page, job) DO UPDATE SET body = excluded.body, marks = excluded.marks, engine = excluded.engine, model = excluded.model,
			created_by = excluded.created_by, created_at = excluded.created_at`,
		[file.id, draft.page, job, draft.body, draft.marks && JSON.stringify(draft.marks), draft.engine, draft.model, viewer.memberId, Date.now()]
	);
	await used(working, job === 'read' ? 'item.software_read_page' : 'item.software_described_picture', { file: file.name, page: draft.page, by: name, model: draft.model });
}

/** The history says who asked whom, and never what was on the page. */
export const used = ({ env, viewer, item }: Working, action: string, detail: Record<string, unknown>) =>
	record(env.DB, { actor: viewer, action, targetType: 'item', targetId: item.id, collectionId: item.collection_id, detail: { accession: item.accession, ...detail } });

const isPage = (file: ScanRow, page: number) => Number.isInteger(page) && page > 0 && page <= (file.pages ?? (file.mime === 'application/pdf' ? 5000 : 1));

async function mustBeUntyped(db: D1Database, file: ScanRow, page: number) {
	if (!isPage(file, page)) error(400, 'There is no such page.');
	if (await one(db, "SELECT 1 FROM passage WHERE file_id = ? AND page = ? AND source = 'typed'", [file.id, page])) error(409, 'A person has already typed this page.');
}

/** Reads one page of handwriting through a service, twice when there is a second model. */
export async function readPage(working: Working, file: ScanRow, page: number, picture: Uint8Array, sure: string): Promise<{ found: boolean }> {
	const { env, item } = working;
	const allowed = await mustBeAllowed(working, 'read', sure, 'server');
	await mustBeUntyped(env.DB, file, page);
	const draft = await withReaders(env, item.collection_id, allowed, 1, async (readers): Promise<PageDraft> => {
		const [first, second] = await Promise.allSettled(readers.slice(0, 2).map((reader) => reader.ask({ words: READ_PROMPT, picture })));
		if (first.status === 'rejected') throw first.reason;
		const body = tidyPage(first.value);
		const compared = second?.status === 'fulfilled';
		return { page, body, marks: compared ? compareReadings(body, tidyPage(second.value)) : null, engine: allowed.engine, model: readers.slice(0, compared ? 2 : 1).map((reader) => reader.model).join(', ') };
	});
	await keepDraft(working, file, 'read', draft, allowed.name);
	return { found: draft.body !== '' };
}

/** Keeps what a person's own browser made of a page. */
export async function keepBrowserReading(working: Working, file: ScanRow, page: number, words: string): Promise<{ found: boolean }> {
	const allowed = await mustBeAllowed(working, 'read', '', 'browser');
	await mustBeUntyped(working.env.DB, file, page);
	const body = tidyPage(words);
	await keepDraft(working, file, 'read', { page, body, marks: null, engine: 'browser', model: READING_MODEL }, allowed.name);
	return { found: body !== '' };
}

export async function describePicture(working: Working, file: ScanRow, picture: Uint8Array, sure: string): Promise<{ body: string }> {
	const { env, item } = working;
	if (!file.mime.startsWith('image/')) error(400, 'That is not a picture.');
	const allowed = await mustBeAllowed(working, 'describe', sure, 'server');
	const { body, model } = await withReaders(env, item.collection_id, allowed, 1, async ([reader]) => ({ body: plainDescription(await reader.ask({ words: DESCRIBE_PROMPT, picture })), model: reader.model }));
	await keepDraft(working, file, 'describe', { page: 1, body, marks: null, engine: allowed.engine, model }, allowed.name);
	return { body };
}

/** A person's corrections stay with the draft until they say they have checked the page. */
export async function correctDraft(db: D1Database, file: ScanRow, page: number, words: string) {
	const changed = await one(db, "UPDATE helper_draft SET body = ? WHERE file_id = ? AND page = ? AND job = 'read' RETURNING page", [words.slice(0, 100_000), file.id, page]);
	if (!changed) error(409, 'That draft is gone. Open the page again.');
}

/** From here on the words are the person's, kept the same way as words they typed. */
export async function acceptDraft({ env, viewer, item }: Working, file: ScanRow, page: number, words: string) {
	const db = env.DB;
	if (!(await one(db, "SELECT 1 FROM helper_draft WHERE file_id = ? AND page = ? AND job = 'read'", [file.id, page]))) error(409, 'That draft is gone. Open the page again.');
	if (!words.trim()) error(400, 'There are no words to keep. Throw the draft away if the page is empty.');
	const saved = await saveWords(db, viewer, item, file.id, { source: 'typed', pages: [{ page, body: words }] });
	if (!saved.ok) error(400, saved.reason);
	await dropDraft(db, file.id, page, 'read');
	return { movedToReview: saved.movedToReview };
}

export const dropDraft = (db: D1Database, fileId: string, page: number, job: 'read' | 'describe') => run(db, 'DELETE FROM helper_draft WHERE file_id = ? AND page = ? AND job = ?', [fileId, page, job]);

/** Once a person has written what a picture shows, the draft has done its work. */
export const dropDescriptions = (db: D1Database, itemId: string) => run(db, "DELETE FROM helper_draft WHERE job = 'describe' AND file_id IN (SELECT id FROM file WHERE item_id = ?)", [itemId]);

// -------------------------------------------------------------- suggestions

const MOST_TEXT = 24_000;
const PAGE_OF_TEXT = 6_000;

export interface KeptSuggestion extends Suggestion {
	id: string;
}

export const suggestionsOf = (db: D1Database, itemId: string) =>
	all<KeptSuggestion>(
		db,
		`SELECT helper_suggestion.id, helper_suggestion.kind, helper_suggestion.words, helper_suggestion.iso, helper_suggestion.quote, helper_suggestion.page
		 FROM helper_suggestion JOIN item ON item.id = helper_suggestion.item_id
		 WHERE helper_suggestion.item_id = ? AND helper_suggestion.state = 'new' AND ${STILL_ALLOWED} ORDER BY helper_suggestion.rowid`,
		[itemId]
	);

/** The words of an item's pages, in order, or its description when it has none. Transcripts are not used. */
async function textOf(db: D1Database, item: ItemRow): Promise<{ number: number | null; body: string }[]> {
	const [files, words] = await Promise.all([loadScans(db, item.id), all<{ file_id: string; page: number; body: string }>(db, 'SELECT file_id, page, body FROM passage WHERE item_id = ?', [item.id])]);
	const pages = numberPages(files).flatMap(({ number, fileId, page }) => words.filter((row) => row.file_id === fileId && row.page === page && row.body.trim()).map(({ body }) => ({ number, body })));
	return pages.length ? pages : [item.summary, item.description].filter((body) => body?.trim()).map((body) => ({ number: null, body }));
}

export async function suggest(working: Working, sure: string): Promise<{ found: number; whole: boolean }> {
	const { env, item } = working;
	const db = env.DB;
	const allowed = await mustBeAllowed(working, 'suggest', sure, 'server');
	const pages = await textOf(db, item);
	const sent: typeof pages = [];
	let length = 0;
	for (const page of pages) {
		if (length >= MOST_TEXT) break;
		sent.push({ ...page, body: page.body.slice(0, MOST_TEXT - length) });
		length += page.body.length;
	}
	if (!length) error(400, 'There are no words to look through yet. Type out the pages, or write a description, first.');
	const text = sent.map((page) => page.body).join('\n\n');
	const { found, model } = await withReaders(env, item.collection_id, allowed, Math.ceil(text.length / PAGE_OF_TEXT), async ([reader]) => {
		const found = checkSuggestions(await reader.ask({ words: SUGGEST_PROMPT + text, shape: SUGGEST_SHAPE }), sent);
		if (!found) throw new HelpError('strange');
		return { found, model: reader.model };
	});
	const decided = new Set((await all<{ same: string }>(db, "SELECT kind || ' ' || lower(words) AS same FROM helper_suggestion WHERE item_id = ? AND state != 'new'", [item.id])).map((row) => row.same));
	const fresh = found.filter((one) => !decided.has(`${one.kind} ${one.words.toLowerCase()}`));
	await db.batch([
		stmt(db, "DELETE FROM helper_suggestion WHERE item_id = ? AND state = 'new'", [item.id]),
		...fresh.map((one) => stmt(db, 'INSERT INTO helper_suggestion (id, item_id, kind, words, iso, quote, page, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [newId(), item.id, one.kind, one.words, one.iso, one.quote, one.page, Date.now()]))
	]);
	await used(working, 'item.software_suggested', { by: allowed.name, model, found: fresh.length });
	return { found: fresh.length, whole: length <= MOST_TEXT && sent.length === pages.length };
}

export type Decision = 'ignore' | 'person' | 'subject' | 'place' | 'date';

/** A person's decision about one suggestion, with their own wording of it. */
export async function decide({ env, viewer, item }: Working, id: string, as: Decision, words: string): Promise<{ movedToReview: boolean }> {
	const db = env.DB;
	const row = await one<KeptSuggestion>(db, "SELECT id, kind, words, iso, quote, page FROM helper_suggestion WHERE id = ? AND item_id = ? AND state = 'new'", [id, item.id]);
	if (!row) error(409, 'That suggestion is gone. Open the page again.');
	if (item.status === 'withdrawn') error(400, 'This item was withdrawn.');
	const value = words.replace(/\s+/g, ' ').trim().slice(0, as === 'date' ? 120 : 200);
	if (as !== 'ignore' && !value) error(400, 'Write something first.');
	let movedToReview = false;
	if (as === 'person') await addPerson(db, viewer, item, value, row);
	else if (as !== 'ignore') {
		movedToReview = await sendBackForReview(db, item, viewer);
		if (as === 'subject') {
			const had = await all<{ subject: string }>(db, 'SELECT subject FROM item_subject WHERE item_id = ?', [item.id]);
			await setSubjects(db, item.id, [...had.map((one) => one.subject), value]);
		} else await updateItem(db, item.id, as === 'place' ? { place: value } : { date_text: value, date_sort: dateSort(value) });
		await record(db, {
			actor: viewer,
			action: 'item.edited',
			targetType: 'item',
			targetId: item.id,
			collectionId: item.collection_id,
			detail: { accession: item.accession, changed: [as === 'subject' ? 'subjects' : as === 'date' ? 'date_text' : 'place'], from: 'suggestion' }
		});
	}
	await run(db, 'UPDATE helper_suggestion SET state = ? WHERE id = ?', [as === 'ignore' ? 'ignored' : 'accepted', id]);
	return { movedToReview };
}

/** Ties a name to the item. A name the collection already has is used again. */
async function addPerson(db: D1Database, viewer: Viewer, item: ItemRow, name: string, row: KeptSuggestion) {
	await requireFeature(db, item.collection_id, 'names');
	const known = await one<ReviewedRow>(
		db,
		`SELECT person.* FROM person JOIN person_name ON person_name.person_id = person.id WHERE person.collection_id = ? AND person_name.normalized = ? ORDER BY person.created_at LIMIT 1`,
		[item.collection_id, normalizeName(name)]
	);
	const personId = known?.id ?? newId();
	const common = { actor: viewer, targetType: 'person', targetId: personId, collectionId: item.collection_id };
	if (known) await reopenFor(db, viewer, 'person', known);
	else {
		const now = Date.now();
		await db.batch([
			stmt(db, 'INSERT INTO person (id, collection_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', [personId, item.collection_id, name, now, now]),
			stmt(db, 'INSERT INTO person_name (id, person_id, name, normalized, phonetic) VALUES (?, ?, ?, ?, ?)', [newId(), personId, name, normalizeName(name), phonetic(name)])
		]);
		await record(db, { ...common, action: 'person.created' });
	}
	await run(db, "INSERT INTO mention (id, person_id, item_id, page, as_written, reading, note) VALUES (?, ?, ?, ?, ?, 'clear', '')", [newId(), personId, item.id, row.page, row.words]);
	await record(db, { ...common, action: 'person.mention_added' });
}
