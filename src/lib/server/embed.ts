/**
 * Showing public material on other websites.
 *
 * Everything here is decided for ANONYMOUS. The routes never look at who is
 * signed in, so nothing a steward can see could reach another site.
 */
import { fail, isHttpError, type RequestEvent } from '@sveltejs/kit';
import { render } from 'svelte/server';
import ExhibitView from '../exhibit/ExhibitView.svelte';
import { clock } from '../exhibit/layout.ts';
import type { Entry, ExhibitBlock, ExhibitItem, ExhibitPlace, ShownExhibit } from '../exhibit/types.ts';
import { ANY_SITE, frameAncestors, parseSites, readEmbedSites, siteAllowed } from '../shared/embed.ts';
import { toVtt } from '../shared/transcript.ts';
import { ANONYMOUS, canSeeEntity, canSeeRecord, loadItemCircles } from './access.ts';
import { record } from './audit.ts';
import { readFeatures, type CollectionRow } from './collections.ts';
import { shownCue } from './cues.ts';
import { all, one, placeholders, randomToken, run, sha256Hex } from './db.ts';
import { addressFor, forElsewhere } from './embed-html.ts';
import { exhibitItems, showExhibit } from './exhibits.ts';
import { chooseFile, serveFile } from './files.ts';
import { requireSteward, text } from './guards.ts';
import type { ItemRow } from './items.ts';
import { placeForPage, visiblePlaces } from './places.ts';
import { blocksFor, itemFor, type StoryRow } from './stories.ts';
import { loadTour, type StopPicture } from './tours.ts';

// ---------------------------------------------------------------------------
// Who may ask

/** Every refusal, whatever the reason, is this same answer. */
export function notFound(): Response {
	return new Response(JSON.stringify({ message: 'We could not find that.' }), {
		status: 404,
		headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', Vary: 'Origin' }
	});
}

/**
 * Whether the page asking is on a website the collection allows. The archive's
 * own pages always are. A request that does not say where it comes from is not.
 */
export function mayAsk(request: Request, sites: string[]): boolean {
	const origin = request.headers.get('origin');
	if (origin) return siteAllowed(sites, origin) || origin === new URL(request.url).origin;
	return request.headers.get('sec-fetch-site') === 'same-origin';
}

/** Opens one answer to the website that asked, and to no other. */
export function openTo(request: Request, headers: Headers) {
	const origin = request.headers.get('origin');
	if (origin) headers.set('Access-Control-Allow-Origin', origin);
	headers.append('Vary', 'Origin');
	headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
	headers.set('X-Robots-Tag', 'noindex');
}

export function preflight(request: Request): Response {
	const headers = new Headers({ 'Access-Control-Allow-Methods': 'GET, HEAD', 'Access-Control-Allow-Headers': 'Range, If-None-Match', 'Access-Control-Max-Age': '600' });
	openTo(request, headers);
	return new Response(null, { status: 204, headers });
}

/** Sent afresh or confirmed unchanged on every visit, so taking something down works at once. */
export async function revalidated(request: Request, body: string, headers: Headers): Promise<Response> {
	const etag = `"${(await sha256Hex(body)).slice(0, 32)}"`;
	headers.set('ETag', etag);
	headers.set('Cache-Control', 'private, no-cache');
	const known = (request.headers.get('if-none-match') ?? '').split(',').map((tag) => tag.trim().replace(/^W\//, ''));
	return known.includes(etag) ? new Response(null, { status: 304, headers }) : new Response(body, { headers });
}

// ---------------------------------------------------------------------------
// What an address shows

export interface Found {
	collection: CollectionRow;
	sites: string[];
	/** Null when a visitor may not see it. */
	show(): Promise<ShownExhibit | null>;
}

const collectionWhere = (db: D1Database, where: string, value: string) =>
	one<CollectionRow>(db, `SELECT collection.* FROM collection ${where}`, [value]);

/** Reads the ordinary address of a public page. */
export async function findPath(db: D1Database, archive: string, address: string): Promise<Found | null> {
	let parts: string[];
	let start = 0;
	try {
		const url = new URL(address, 'https://archive.invalid');
		if (!address.startsWith('/') || url.hostname !== 'archive.invalid') return null;
		parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
		start = Math.max(0, Math.floor(Number(url.searchParams.get('t')) || 0));
	} catch {
		return null;
	}
	const [area, key, section, name] = parts;
	const found = (collection: CollectionRow | null, show: (collection: CollectionRow) => Promise<ShownExhibit | null>): Found | null =>
		collection ? { collection, sites: readEmbedSites(collection.embed_sites), show: () => show(collection) } : null;

	if (area === 'i' && parts.length === 2) {
		return found(await collectionWhere(db, 'JOIN item ON item.collection_id = collection.id WHERE item.accession = ?', key), (c) => showItem(db, archive, c, key, start));
	}
	if (area === 'p' && parts.length === 2) {
		return found(await collectionWhere(db, 'JOIN place ON place.collection_id = collection.id WHERE place.id = ?', key), (c) => showPlace(db, archive, c, key));
	}
	if (area !== 'c') return null;
	const collection = await collectionWhere(db, 'WHERE slug = ?', key);
	if (section === 'places' && parts.length === 3) return found(collection, (c) => showPlaces(db, archive, c));
	if (section === 'stories' && parts.length === 4) return found(collection, (c) => showStory(db, archive, c, name));
	if (section === 'tours' && parts.length === 4) return found(collection, (c) => showTour(db, archive, c, name));
	if (section === 'exhibits' && parts.length === 4) return found(collection, (c) => showExhibit(db, ANONYMOUS, name, c));
	return null;
}

const shell = (archive: string, collection: CollectionRow, page: Pick<ShownExhibit, 'path' | 'title' | 'blocks'> & Partial<ShownExhibit>): ShownExhibit => ({
	subtitle: '',
	summary: '',
	credits: '',
	look: 'light',
	cover: null,
	archive,
	collection: { slug: collection.slug, title: collection.title },
	...page
});

/** Items by number, as a visitor may see them. D1 takes a hundred values to a query. */
async function itemsByNumber(db: D1Database, accessions: string[]): Promise<Map<string, ExhibitItem>> {
	const out = new Map<string, ExhibitItem>();
	const wanted = [...new Set(accessions)];
	for (let i = 0; i < wanted.length; i += 80) {
		const some = wanted.slice(i, i + 80);
		const ids = await all<{ id: string }>(db, `SELECT id FROM item WHERE accession IN (${placeholders(some)})`, some);
		for (const item of (await exhibitItems(db, ANONYMOUS, ids.map((row) => row.id))).values()) out.set(item.accession, item);
	}
	return out;
}

const anchorFor = (text: string, index: number) =>
	`${text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'part'}-${index + 1}`;

async function showStory(db: D1Database, archive: string, collection: CollectionRow, slug: string): Promise<ShownExhibit | null> {
	if (!readFeatures(collection.features).stories) return null;
	const story = await one<StoryRow>(db, 'SELECT * FROM story WHERE collection_id = ? AND slug = ?', [collection.id, slug]);
	if (!story || !canSeeEntity(ANONYMOUS, story)) return null;
	const [rows, cover] = await Promise.all([blocksFor(db, ANONYMOUS, story.id), itemFor(db, ANONYMOUS, story.cover_item_id)]);
	const items = await itemsByNumber(db, [
		...(cover ? [cover.accession] : []),
		...rows.flatMap((row) => ((row.kind === 'item' || row.kind === 'quote') && row.item ? [row.item.accession] : []))
	]);
	const blocks: ExhibitBlock[] = [];
	for (const [index, row] of rows.entries()) {
		if (row.kind === 'heading') {
			blocks.push({ kind: 'section', anchor: anchorFor(row.body, index), layout: 'plain', title: row.body, body: '', cover: null });
		} else if (row.kind === 'text') {
			blocks.push({ kind: 'text', layout: 'column', title: '', body: row.body });
		} else if (row.kind === 'item') {
			const thing = items.get(row.item.accession);
			if (thing) blocks.push({ kind: 'item', layout: 'wide', title: '', body: '', item: { thing, caption: row.caption } });
		} else if (row.kind === 'quote') {
			const item = row.item ? (items.get(row.item.accession) ?? null) : null;
			// Quotes drawn from an item are that item's words. No item, no words.
			if (row.item && !item) continue;
			blocks.push({ kind: 'quote', layout: 'column', body: row.body, attribution: row.attribution, item, start: row.at });
		} else {
			// Places one after another share a map.
			const last = blocks[blocks.length - 1];
			const entry = { thing: row.place, caption: row.caption };
			if (last?.kind === 'map') last.places.push(entry);
			else blocks.push({ kind: 'map', layout: 'wide', title: '', body: '', places: [entry] });
		}
	}
	return shell(archive, collection, {
		path: `/c/${collection.slug}/stories/${story.slug}`,
		title: story.title,
		summary: story.summary,
		cover: cover ? (items.get(cover.accession) ?? null) : null,
		blocks
	});
}

async function showItem(db: D1Database, archive: string, collection: CollectionRow, accession: string, start: number): Promise<ShownExhibit | null> {
	const item = await one<ItemRow>(db, 'SELECT * FROM item WHERE accession = ?', [accession]);
	if (!item || item.status === 'withdrawn' || !canSeeRecord(ANONYMOUS, item, await loadItemCircles(db, item.id))) return null;
	const thing = (await exhibitItems(db, ANONYMOUS, [item.id], { lines: true })).get(item.id);
	if (!thing) return null;
	const entry: Entry<ExhibitItem> = { thing, caption: '' };
	return shell(archive, collection, {
		path: `/i/${item.accession}`,
		title: thing.title,
		subtitle: [thing.creator, thing.date_text].filter(Boolean).join(' · '),
		summary: item.summary,
		blocks: [
			thing.media
				? { kind: 'recording', layout: 'player', title: '', body: '', item: entry, start: start || null, end: null }
				: { kind: 'item', layout: 'wide', title: '', body: '', item: entry }
		]
	});
}

async function showPlace(db: D1Database, archive: string, collection: CollectionRow, id: string): Promise<ShownExhibit | null> {
	const page = await placeForPage(db, ANONYMOUS, id);
	if (!page) return null;
	const place: ExhibitPlace = { id: page.place.id, name: page.place.name, summary: '', point: page.point };
	const items = await itemsByNumber(db, page.items.map((item) => item.accession));
	const entries = page.items.flatMap((item) => {
		const thing = items.get(item.accession);
		return thing ? [{ thing, caption: item.note }] : [];
	});
	const blocks: ExhibitBlock[] = [{ kind: 'map', layout: 'wide', title: '', body: '', places: [{ thing: place, caption: '' }] }];
	if (entries.length) blocks.push({ kind: 'gallery', layout: 'grid', title: 'From this place', body: '', items: entries });
	return shell(archive, collection, { path: `/p/${page.place.id}`, title: page.place.name, summary: page.place.summary, blocks });
}

async function showPlaces(db: D1Database, archive: string, collection: CollectionRow): Promise<ShownExhibit | null> {
	if (!readFeatures(collection.features).places) return null;
	const places = await visiblePlaces(db, ANONYMOUS, collection.id);
	if (!places.length) return null;
	return shell(archive, collection, {
		path: `/c/${collection.slug}/places`,
		title: 'Places',
		subtitle: collection.title,
		blocks: [
			{
				kind: 'map',
				layout: 'wide',
				title: '',
				body: '',
				places: places.map(({ id, name, summary, point }) => ({ thing: { id, name, summary, point }, caption: '' }))
			}
		]
	});
}

/** A picture at a stop, as an exhibit hangs it. */
const hung = (picture: StopPicture, caption = picture.caption): Entry<ExhibitItem> => ({
	thing: {
		accession: picture.accession,
		title: picture.title,
		kind: 'photograph',
		creator: '',
		date_text: caption.includes(picture.date) ? '' : picture.date,
		date_sort: null,
		credit: picture.credit,
		content_note: picture.note,
		image: picture.image,
		media: null
	},
	caption
});

/**
 * A walking tour: each stop a section, with its pictures, words and recording in
 * the same blocks an exhibit has. It is built from what loadTour() gives a
 * stranger, so nothing here decides who may see what.
 */
async function showTour(db: D1Database, archive: string, collection: CollectionRow, slug: string): Promise<ShownExhibit | null> {
	let data: Awaited<ReturnType<typeof loadTour>>;
	try {
		data = await loadTour(db, ANONYMOUS, collection.slug, slug);
	} catch (error) {
		if (isHttpError(error, 404)) return null;
		throw error;
	}
	const { tour, stops } = data;
	const path = `/c/${collection.slug}/tours/${tour.slug}`;
	const onFoot = tour.travel !== 'anywhere';
	const things = await itemsByNumber(db, stops.flatMap((stop) => stop.item?.accession ?? []));
	const blocks: ExhibitBlock[] = [];
	for (const stop of stops) {
		blocks.push({
			kind: 'section',
			anchor: `stop-${stop.n}`,
			layout: 'plain',
			title: stop.title,
			body: '',
			cover: null,
			stop: { n: stop.n, place: stop.title === stop.place.name ? null : { id: stop.place.id, name: stop.place.name }, landmark: stop.landmark }
		});
		const named = (word: string, picture: StopPicture) => hung(picture, [`**${word}.**`, picture.caption].filter(Boolean).join(' '));
		const [first, ...others] = stop.pictures;
		if (stop.pair) blocks.push({ kind: 'compare', layout: 'side', title: '', body: '', items: [named('Then', stop.pair.then), named('Now', stop.pair.now)] });
		else if (first) blocks.push({ kind: 'item', layout: 'wide', title: '', body: '', item: hung(first) });
		if (stop.body) blocks.push({ kind: 'text', layout: 'column', title: '', body: stop.body });
		if (stop.voice) {
			const { media, lines, start, end, accession, title, credit, note } = stop.voice;
			const thing: ExhibitItem = { accession, title, kind: 'interview', creator: '', date_text: '', date_sort: null, credit, content_note: note, image: null, media: { ...media, captions: lines.length > 0, lines } };
			blocks.push({ kind: 'recording', layout: 'player', title: '', body: '', item: { thing, caption: '' }, start: start || null, end });
		}
		const more = stop.pair ? stop.pictures : others;
		if (more.length === 1) blocks.push({ kind: 'item', layout: 'wide', title: '', body: '', item: hung(more[0]) });
		else if (more.length) blocks.push({ kind: 'gallery', layout: 'wall', title: '', body: '', items: more.map((picture) => hung(picture)) });
		if (stop.around) blocks.push({ kind: 'item', layout: 'wide', title: '', body: '', item: hung(stop.around, `${stop.around.caption} [Look around in this picture](${path}#stop-${stop.n})`.trim()) });
		const thing = stop.item && things.get(stop.item.accession);
		const met = [stop.voice, stop.pair?.then, stop.pair?.now, stop.around, ...stop.pictures].some((one) => one?.accession === stop.item?.accession);
		if (thing && !met) {
			// A long recording is played on its own page, from the moment the stop is about.
			const caption = stop.at === null ? '' : `[Play from ${clock(stop.at)}](/i/${thing.accession}?t=${stop.at})`;
			blocks.push({ kind: 'item', layout: 'wide', title: '', body: '', item: { thing: { ...thing, media: null }, caption } });
		}
	}
	const pictures = stops.flatMap((stop) => [...(stop.pair ? [stop.pair.then] : []), ...stop.pictures]).filter((picture) => !picture.note);
	const cover = pictures.find((picture) => picture.scenic) ?? pictures[0];
	const heard = stops.filter((stop) => stop.voice).length;
	const far = data.map.legs.reduce((sum, leg) => sum + leg.meters, 0);
	return shell(archive, collection, {
		path,
		title: tour.title,
		summary: tour.summary,
		credits: tour.credits,
		cover: cover ? hung(cover).thing : null,
		blocks,
		tour: {
			facts: [
				`${stops.length} ${stops.length === 1 ? 'stop' : 'stops'}`,
				heard ? `${heard} with something to hear` : '',
				tour.length_note || (far > 80 && onFoot ? `${(far / 1609.34).toFixed(1)} miles on foot` : '')
			]
				.filter(Boolean)
				.join(' · '),
			care: tour.care_note,
			walk: onFoot && stops.length ? `${path}/walk` : null,
			stops: stops.map(({ n, title, place }) => ({ n, name: title, point: place.point })),
			route: data.map.route,
			from_streets: data.streets !== null || data.map.legs.some((leg) => !leg.straight),
			streets: data.streets
		}
	});
}

// ---------------------------------------------------------------------------
// How it is sent

export function renderShown(shown: ShownExhibit, options: { origin: string; files: string; shadow: boolean; heading: number }): string {
	// The view writes the archive's own addresses, and forElsewhere() turns them into the ones used here.
	const { body } = render(ExhibitView, { props: { exhibit: shown, base: options.origin, heading: options.heading as 1 | 2 } });
	return forElsewhere(body, options);
}

/** The same facts as plain data, with full addresses, for people building their own page. */
export function asData(shown: ShownExhibit, origin: string) {
	const at = { origin, files: `${origin}/embed/v1/file` };
	const item = (thing: ExhibitItem) => ({
		...thing,
		url: addressFor(`/i/${thing.accession}`, at),
		image: thing.image && { ...thing.image, url: addressFor(`/file/${thing.image.id}/picture?size=web`, at) },
		media: thing.media && {
			...thing.media,
			url: addressFor(`/file/${thing.media.id}/recording`, at),
			captions_url: thing.media.captions ? addressFor(`/i/${thing.accession}/captions/${thing.media.id}`, at) : null
		}
	});
	const entry = ({ thing, caption }: Entry<ExhibitItem>) => ({ thing: item(thing), caption });
	return {
		...shown,
		// The streets are only lines to draw. What is left is what a tour is made of.
		tour: shown.tour && { ...shown.tour, walk: shown.tour.walk && origin + shown.tour.walk, streets: undefined },
		url: origin + shown.path,
		cover: shown.cover && item(shown.cover),
		blocks: shown.blocks.map((block) => {
			switch (block.kind) {
				case 'section':
					return { ...block, cover: block.cover && item(block.cover) };
				case 'quote':
					return { ...block, item: block.item && item(block.item) };
				case 'item':
				case 'recording':
					return { ...block, item: entry(block.item) };
				case 'gallery':
				case 'compare':
				case 'timeline':
					return { ...block, items: block.items.map(entry) };
				case 'map':
					return { ...block, places: block.places.map(({ thing, caption }) => ({ thing: { ...thing, url: `${origin}/p/${thing.id}` }, caption })) };
				default:
					return block;
			}
		})
	};
}

/** Which websites may show the collection a file belongs to. */
export async function sitesForFile(db: D1Database, fileId: string): Promise<{ id: string; sites: string[] } | null> {
	const row = await one<{ id: string; embed_sites: string }>(
		db,
		`SELECT collection.id, collection.embed_sites FROM file JOIN item ON item.id = file.item_id JOIN collection ON collection.id = item.collection_id WHERE file.id = ?`,
		[fileId]
	);
	return row ? { id: row.id, sites: readEmbedSites(row.embed_sites) } : null;
}

/** A picture, a recording, or its captions, as a visitor may have it. Null for anything else. */
export async function publicFile(env: Env, request: Request, fileId: string, name: string): Promise<Response | null> {
	if (name === 'captions.vtt') {
		if (!(await chooseFile(env.DB, ANONYMOUS, fileId, { original: false, bucket: env.FILES }))) return null;
		const cues = await all<{ start_ms: number; end_ms: number; speaker: string; body: string }>(
			env.DB,
			`SELECT start_ms, end_ms, speaker, body FROM cue WHERE file_id = ? AND ${shownCue()} ORDER BY start_ms`,
			[fileId]
		);
		return revalidated(request, toVtt(cues), new Headers({ 'Content-Type': 'text/vtt; charset=utf-8' }));
	}
	try {
		const response = await serveFile(env, ANONYMOUS, fileId, request, false);
		// Documents are read on the archive itself.
		if (!/^(image|audio|video)\//.test(response.headers.get('Content-Type') ?? '')) {
			await response.body?.cancel();
			return null;
		}
		return response;
	} catch (error) {
		if (isHttpError(error, 404)) return null;
		throw error;
	}
}

// ---------------------------------------------------------------------------
// The version in a frame

/**
 * A frame's pictures cannot say which website the frame is on: they come from
 * the archive's own page, and some builders take even that away. So the page in
 * the frame, which the browser shows only on allowed sites, hands its pictures
 * a pass. It opens nothing by itself. Every file is still checked as it is asked for.
 */
const PASS_HOURS = 12;

async function passKey(db: D1Database): Promise<CryptoKey> {
	const read = () => one<{ value: string }>(db, "SELECT value FROM setting WHERE key = 'embed_key'");
	let row = await read();
	if (!row) {
		await run(db, "INSERT INTO setting (key, value) VALUES ('embed_key', ?) ON CONFLICT(key) DO NOTHING", [randomToken()]);
		row = await read();
	}
	return crypto.subtle.importKey('raw', new TextEncoder().encode(row!.value), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

export async function makePass(db: D1Database, collectionId: string): Promise<string> {
	const words = `${collectionId}.${Math.floor(Date.now() / 1000) + PASS_HOURS * 3600}`;
	return `${words}.${hex(await crypto.subtle.sign('HMAC', await passKey(db), new TextEncoder().encode(words)))}`;
}

export async function passOpens(db: D1Database, pass: string, collectionId: string): Promise<boolean> {
	const match = pass.match(/^(([^.]+)\.(\d+))\.([0-9a-f]{64})$/);
	if (!match || match[2] !== collectionId || Number(match[3]) < Date.now() / 1000) return false;
	const signature = Uint8Array.from(match[4].match(/../g)!, (pair) => parseInt(pair, 16));
	return crypto.subtle.verify('HMAC', await passKey(db), signature, new TextEncoder().encode(match[1]));
}

export { frameAncestors };

// ---------------------------------------------------------------------------
// The setting

export const showElsewhere = async (event: RequestEvent) => {
	const form = await event.request.formData();
	const id = text(form, 'collection', 40);
	const viewer = requireSteward(event, id);
	const choice = text(form, 'show_on', 10);
	let sites: string[] = [];
	if (choice === 'any') sites = [ANY_SITE];
	else if (choice === 'these') {
		const read = parseSites(text(form, 'sites', 8000));
		if ('problem' in read) return fail(400, { problem: read.problem });
		if (!read.sites.length) return fail(400, { problem: 'Write the address of at least one website, or choose “No other website”.' });
		sites = read.sites;
	}
	const db = event.locals.db;
	const before = await one<{ embed_sites: string }>(db, 'SELECT embed_sites FROM collection WHERE id = ?', [id]);
	const was = readEmbedSites(before?.embed_sites);
	if (JSON.stringify(was) !== JSON.stringify(sites)) {
		await run(db, 'UPDATE collection SET embed_sites = ? WHERE id = ?', [JSON.stringify(sites), id]);
		await record(db, { actor: viewer, action: 'collection.other_websites_changed', collectionId: id, detail: { before: was, after: sites } });
	}
	return { saved: true };
};
