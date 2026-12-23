// Pages in other languages: who gets which, that nobody gets somebody else's,
// and that consent is asked in words people can check against the English.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { anonymous, fetch, ORIGIN, Person } from '../support/client.mjs';
import { HARBOR, member, sha256, sql, steward } from '../support/helpers.mjs';

const SETTINGS = '/desk/settings/languages';
const NOTICE = /Esta traducción la hizo un programa de computadora/;
let owner;
let ana;

const visit = async (path, headers = {}) => {
	const response = await fetch(ORIGIN + path, { headers: { connection: 'close', ...headers }, redirect: 'manual' });
	return { status: response.status, headers: response.headers, body: await response.text(), cookies: response.headers.getSetCookie() };
};
const htmlLang = (page) => page.body.match(/<html lang="([^"]*)"/)?.[1];
const detail = (action) => JSON.parse(sql(`SELECT detail FROM event WHERE action = '${action}' ORDER BY seq DESC LIMIT 1`)[0].detail);

test('people: the owner and a steward', async () => {
	owner = await member('Lena Languages', { circles: [] });
	sql("UPDATE member SET is_owner = 1 WHERE name = 'Lena Languages'");
	ana = await steward('Ana Languages');
});

test('nothing is offered to begin with, so every page is in English whatever a visitor asks for', async () => {
	for (const [path, headers] of [
		['/', { 'accept-language': 'es' }],
		['/?lang=es', {}],
		['/', { cookie: 'lang=es' }]
	]) {
		const page = await visit(path, headers);
		assert.equal(htmlLang(page), 'en');
		assert.match(page.body, /Skip to content/);
		assert.doesNotMatch(page.body, /class="languages/, 'there is nothing to choose');
		assert.deepEqual(page.cookies, []);
		assert.equal(page.headers.get('vary')?.includes('Accept-Language') ?? false, false);
	}
});

test('only the owner may choose the languages', async () => {
	assert.equal((await ana.get(SETTINGS)).status, 404);
	assert.notEqual((await ana.form(`${SETTINGS}?/offer`, { offered: 'es', own: 'en' })).type, 'success');
	assert.equal((await visit(SETTINGS)).status === 200, false);

	const page = await owner.text(SETTINGS);
	assert.equal(page.status, 200);
	assert.match(page.body, /Español/);
	const saved = await owner.form(`${SETTINGS}?/offer`, { offered: ['es', 'xx'], own: 'en' });
	assert.equal(saved.type, 'success', JSON.stringify(saved.result));
	assert.deepEqual(detail('languages.changed').offered, ['en', 'es'], 'a language with no file cannot be offered');
});

test('a visitor gets Spanish from their browser, from a link, and from what they chose before', async () => {
	const browser = await visit('/', { 'accept-language': 'es-MX,es;q=0.9,en;q=0.8' });
	assert.equal(htmlLang(browser), 'es');
	assert.match(browser.body, /Ir al contenido/);
	assert.deepEqual(browser.cookies, [], 'a language the browser asked for is not written down');

	const link = await visit('/search?q=mill&lang=es');
	assert.equal(htmlLang(link), 'es');
	const kept = link.cookies.find((line) => line.startsWith('lang=es'));
	assert.match(kept, /Path=\//);
	assert.match(kept, /HttpOnly/);
	assert.match(kept, /SameSite=Lax/i);

	assert.equal(htmlLang(await visit('/', { cookie: 'lang=es', 'accept-language': 'en' })), 'es');
	const back = await visit('/?lang=en', { cookie: 'lang=es', 'accept-language': 'es' });
	assert.equal(htmlLang(back), 'en');
	assert.match(back.cookies.join(), /lang=en/);

	for (const odd of ['/?lang=ko', '/?lang=', '/?lang=%22%3E%3Cscript%3E', '/?lang=constructor']) assert.equal(htmlLang(await visit(odd)), 'en', odd);
	assert.equal(htmlLang(await visit('/', { 'accept-language': 'ko' })), 'en');
});

test('every page can be read in either language with a plain link', async () => {
	const page = await visit('/browse?view=list', { cookie: 'lang=es' });
	assert.match(page.body, /<a[^>]*href="\?view=list&amp;lang=en"[^>]*lang="en"[^>]*>English<\/a>/);
	assert.match(page.body, /<a[^>]*href="\?view=list&amp;lang=es"[^>]*lang="es"[^>]*>Español<\/a>/);
});

test('one visitor’s language never reaches another', async () => {
	const pages = ['/', '/browse', '/search?q=mill', '/exhibits', '/stories', '/voices', '/map', '/principles', '/signin', '/c/harbor-street-mill', '/c/harbor-street-mill/about', '/no-such-page'];
	const both = await Promise.all(pages.flatMap((path) => [visit(path, { cookie: 'lang=es' }), visit(path)]));
	both.forEach((page, i) => {
		const path = pages[i >> 1];
		assert.equal(htmlLang(page), i % 2 ? 'en' : 'es', path);
		assert.equal(NOTICE.test(page.body), i % 2 === 0, path);
		assert.match(page.headers.get('vary') ?? '', /Cookie/, path);
		assert.match(page.headers.get('vary') ?? '', /Accept-Language/, path);
		assert.match(page.headers.get('cache-control') ?? '', /private|no-store/, path);
		assert.equal(page.headers.get('content-language'), i % 2 ? 'en' : 'es', path);
	});
	const data = await visit('/browse/__data.json', { cookie: 'lang=es' });
	assert.equal(data.status, 200);
	assert.match(data.headers.get('vary') ?? '', /Cookie/);
	assert.match(data.headers.get('cache-control') ?? '', /private|no-store/);
	assert.deepEqual((await visit('/browse/__data.json?lang=es')).cookies, [], 'pointing at a link does not choose a language');
});

test('only the words of the page’s language are sent for', async () => {
	const named = (page) => [...page.body.matchAll(/_app\/immutable\/[\w./-]+\.js/g)].map(([path]) => path);
	const english = await visit('/');
	for (const path of new Set(named(english))) assert.doesNotMatch((await visit(`/${path}`)).body, /Todavía no se ha publicado nada/, path);
});

test('a page in Spanish says that nobody has read the translation, in both languages', async () => {
	const page = await visit('/', { cookie: 'lang=es' });
	assert.match(page.body, NOTICE);
	assert.match(page.body, /lang="en"[^>]*>(<!--.*?-->)*This translation was made by software\. Nobody in the archive has checked it yet\./);
});

test('what the archive wrote stays as it is, and is marked as English', async () => {
	const [item] = sql(`SELECT accession, title, language FROM item WHERE collection_id = '${HARBOR}' AND status = 'published' AND record_access = 'public' AND language = 'en' AND title NOT LIKE '%''%' AND title NOT LIKE '%&%' LIMIT 1`);
	const spanish = await visit(`/i/${item.accession}`, { cookie: 'lang=es' });
	assert.equal(spanish.status, 200);
	assert.match(spanish.body, /<h1[^>]*lang="en"/);
	assert.ok(spanish.body.includes(item.title));
	assert.doesNotMatch((await visit(`/i/${item.accession}`)).body, /<h1[^>]*lang=/, 'there is nothing to mark on an English page');
});

test('the Desk and what other websites and programs fetch stay in English', async () => {
	owner.cookies.set('lang', 'es');
	const desk = await owner.text('/desk/settings');
	assert.match(desk.body, /<html lang="en"/);
	assert.doesNotMatch(desk.body, NOTICE);
	owner.cookies.delete('lang');
	const oai = await visit('/oai?verb=Identify', { cookie: 'lang=es' });
	assert.doesNotMatch(oai.headers.get('vary') ?? '', /Accept-Language/);
});

test('asking for something to be removed shows the English too, and an error comes in Spanish', async () => {
	const page = await visit('/ask?kind=removal', { cookie: 'lang=es' });
	assert.match(page.body, /Si esto le hace daño a usted/);
	assert.match(page.body, /If this harms you, your family or your community, say so\./);

	const visitor = anonymous();
	visitor.cookies.set('lang', 'es');
	const response = await fetch(`${ORIGIN}/ask`, { method: 'POST', headers: { cookie: 'lang=es', origin: ORIGIN, 'content-type': 'application/x-www-form-urlencoded', accept: 'text/html', connection: 'close' }, body: 'kind=removal&body=' });
	assert.match(await response.text(), /Escriba algo primero\./);

	const sent = await visitor.form('/ask', { kind: 'removal', body: 'Es mi abuela.', name: 'Rosa', relation: 'nieta', contact: 'rosa@example.org', website: '' });
	assert.equal(sent.type, 'success', JSON.stringify(sent.result));
	const [row] = sql("SELECT id, shown_in FROM request WHERE name = 'Rosa'");
	assert.equal(row.shown_in, 'es');
	if (sql(`SELECT collection_id FROM request WHERE id = '${row.id}'`)[0].collection_id) assert.match((await ana.text(`/desk/requests/${row.id}`)).body, /The page was in Spanish/);
});

test('a person giving something reads the choices in both languages, and the record keeps the English', async () => {
	// The sample archive has no agreement of its own.
	const words = 'You keep your rights. We keep a copy and share it as you choose.';
	sql(`INSERT INTO agreement (id, collection_id, version, body, body_hash, created_at) SELECT 'languagesagreement01', '${HARBOR}', 1, '${words}', '${sha256(words)}', 0 WHERE NOT EXISTS (SELECT 1 FROM agreement WHERE collection_id = '${HARBOR}')`);
	const made = await ana.form('/desk/deposits?/create', { collection: HARBOR, label: 'Para Luis', note: '', days: '14', uses: '1' });
	assert.equal(made.type, 'success', JSON.stringify(made.result));
	const path = `/deposit/${made.value.link.split('/').pop()}`;
	const luis = new Person('Luis');
	const page = await luis.text(`${path}?lang=es`);
	assert.match(page.body, /Comparta lo que tiene/);
	assert.match(page.body, /Permitir que herramientas de inteligencia artificial lo procesen/);
	assert.match(page.body, /Let AI tools process it/);
	assert.match(page.body, /I have read this and I agree\./);
	assert.match(page.body, /está en inglés/);
	assert.match(page.body, /<div class="agreement[^>]*lang="en"/);

	const bytes = Buffer.from('una carta');
	const hash = sha256(bytes);
	const sent = await fetch(`${ORIGIN}${path}/upload?sha256=${hash}&mime=text%2Fplain&step=single`, { method: 'PUT', headers: luis.headers({ origin: ORIGIN, 'content-type': 'text/plain' }), body: bytes });
	assert.equal(sent.status, 200, await sent.text());
	const [agreement] = sql(`SELECT id, body FROM agreement WHERE collection_id = '${HARBOR}' ORDER BY version DESC LIMIT 1`);
	const done = await luis.json(`${path}/submit`, {
		name: 'Luis Prado',
		agreed: true,
		agreementId: agreement.id,
		terms: { show_public: true, allow_download: false, allow_search: true, allow_ai: false },
		items: [{ title: 'Una carta', file: { sha256: hash, name: 'carta.txt' } }]
	});
	assert.equal(done.status, 200, JSON.stringify(done.data));

	const [deposit] = sql("SELECT id, shown_in, agreement_hash FROM deposit WHERE depositor_name = 'Luis Prado'");
	assert.equal(deposit.shown_in, 'es');
	assert.equal(deposit.agreement_hash, sha256(agreement.body), 'the fingerprint is still that of the agreement itself');
	const kept = detail('deposit.received');
	assert.equal(kept.shown_in, 'es');
	assert.deepEqual(kept.answers, ['Yes: Show it to the public', 'No: Let people download it', 'Yes: Let people search the words in it', 'No: Let AI tools process it', 'Yes: I have read this and I agree.']);
	assert.match((await ana.text(`/desk/deposits/${deposit.id}`)).body, /The page was in Spanish/);
	assert.match((await luis.text(done.data.receipt)).body, /Lo que envió/);
});

let narratorPath;
let interviewId;

test('a person who was interviewed can say no to AI in Spanish, with the English below it', async () => {
	const recording = Buffer.from(`a recording in Spanish ${Date.now()}`);
	const hash = sha256(recording);
	await fetch(`${ORIGIN}/desk/api/blob?sha256=${hash}&mime=audio%2Fmp4&step=single`, { method: 'PUT', headers: ana.headers({ origin: ORIGIN, 'content-type': 'audio/mp4' }), body: recording });
	const made = await ana.json('/desk/api/interviews', { collectionId: HARBOR, narrator: 'Marta Ruiz', interviewer: 'Ana', recorded_on: '2026-11-02', consent_method: 'recorded', duration_ms: 60000, file: { sha256: hash, name: 'x.m4a' } });
	assert.equal(made.status, 200, JSON.stringify(made.data));
	interviewId = made.data.id;
	await ana.form('/desk/settings?/transcripts', { collection: HARBOR, machine_transcripts: 'on' });
	const link = await ana.form(`/desk/items/${interviewId}/interview?/reviewLink`);
	narratorPath = `/narrator/${link.value.link.split('/narrator/')[1]}`;

	const marta = new Person('Marta');
	const page = await marta.text(`${narratorPath}?lang=es`);
	assert.equal(page.status, 200);
	assert.match(page.response.headers.get('cache-control'), /no-store/);
	assert.match(page.body, /Su entrevista, Marta/);
	assert.match(page.body, /¿Quién puede escucharla\?/);
	assert.match(page.body, /Who may listen to it\?/);
	if (/name="machine"/.test(page.body)) assert.match(page.body, /May a computer program write down a first draft of what you said\?/);

	const no = await marta.form(`${narratorPath}?/machine`, { machine: 'no' });
	assert.equal(no.type, 'success', JSON.stringify(no.result));
	assert.deepEqual([detail('interview.software_draft_refused').shown_in, detail('interview.software_draft_refused').answers], ['es', ['No: May a computer program write down a first draft of what you said?']]);

	const yes = await marta.form(`${narratorPath}?/approve`, { listen: 'stewards', search: 'on' });
	assert.equal(yes.type, 'success', JSON.stringify(yes.result));
	assert.equal(sql(`SELECT shown_in FROM interview WHERE item_id = '${interviewId}'`)[0].shown_in, 'es');
	const [event] = sql(`SELECT detail FROM event WHERE target_id = '${interviewId}' AND detail LIKE '%review link%' ORDER BY seq DESC LIMIT 1`);
	assert.deepEqual(JSON.parse(event.detail).answers, ['No: Anyone, once the stewards publish it.', 'Yes: Only the stewards who look after the collection.', 'Yes: Let people find it by searching for words I said']);
	assert.match((await ana.text(`/desk/items/${interviewId}/interview`)).body, /on the Spanish page/);
	// The files that run after this one expect the switch as they found it.
	await ana.form('/desk/settings?/transcripts', { collection: HARBOR });
	assert.equal(sql(`SELECT machine_transcripts FROM collection WHERE id = '${HARBOR}'`)[0].machine_transcripts, 0);
});

test('the owner can correct a sentence, and go back to the one in the file', async () => {
	const found = await owner.text(`${SETTINGS}?in=es&q=${encodeURIComponent('Skip to content')}`);
	assert.match(found.body, /Ir al contenido/);
	const correct = (english, forms) => owner.form(`${SETTINGS}?/correct`, { lang: 'es', english, ...forms });

	assert.equal((await correct('Skip to content', { form_other: 'Saltar <b>al contenido</b>' })).type, 'failure', 'a tag that is not in the English');
	assert.equal((await correct('Page {page}', { form_other: 'Página' })).type, 'failure', 'the number would be lost');
	assert.equal((await correct('Something nobody wrote', { form_other: 'Algo' })).type, 'failure');
	assert.notEqual((await ana.form(`${SETTINGS}?/correct`, { lang: 'es', english: 'Skip to content', form_other: 'Hola' })).type, 'success');

	assert.equal((await correct('Skip to content', { form_other: 'Saltar al contenido' })).type, 'success');
	const page = await visit('/', { cookie: 'lang=es' });
	assert.match(page.body, /Saltar al contenido/);
	assert.doesNotMatch(page.body, /Ir al contenido/);
	assert.match((await visit('/')).body, /Skip to content/);

	const counted = await correct('{n} item | {n} items', { form_one: '{n} cosa', form_other: '{n} cosas' });
	assert.equal(counted.type, 'success', JSON.stringify(counted.result));
	assert.match((await visit('/collections', { cookie: 'lang=es' })).body, /\d cosas/);

	assert.equal((await correct('Skip to content', { form_other: '' })).type, 'success');
	assert.equal((await correct('{n} item | {n} items', {})).type, 'success');
	assert.match((await visit('/', { cookie: 'lang=es' })).body, /Ir al contenido/);
	assert.equal(sql('SELECT COUNT(*) AS n FROM wording')[0].n, 0);
});

test('when a person has read the translation, the notice and the English beside it go', async () => {
	assert.equal((await owner.form(`${SETTINGS}?/read`, { lang: 'es', read: 'on', by: '' })).type, 'failure', 'somebody has to be named');
	assert.equal((await owner.form(`${SETTINGS}?/read`, { lang: 'es', read: 'on', by: 'Rosa Prado' })).type, 'success');
	const home = await visit('/', { cookie: 'lang=es' });
	assert.doesNotMatch(home.body, NOTICE);
	assert.doesNotMatch(home.body, /Rosa Prado/, 'who read it is for the Desk');
	const ask = await visit('/ask?kind=removal', { cookie: 'lang=es' });
	assert.match(ask.body, /Si esto le hace daño a usted/);
	assert.doesNotMatch(ask.body, /If this harms you/);
	assert.match((await owner.text(SETTINGS)).body, /Read by Rosa Prado/);

	assert.equal((await owner.form(`${SETTINGS}?/read`, { lang: 'es' })).type, 'success');
	assert.match((await visit('/', { cookie: 'lang=es' })).body, NOTICE);
});

test('an archive that writes in Spanish is in Spanish unless a visitor asks for English', async () => {
	assert.equal((await owner.form(`${SETTINGS}?/offer`, { own: 'es' })).type, 'success');
	assert.equal(htmlLang(await visit('/', { 'accept-language': 'ko' })), 'es');
	const english = await visit('/', { 'accept-language': 'en-US' });
	assert.equal(htmlLang(english), 'en');
	assert.match(english.body, /lang="es"/, 'the archive’s own words are marked as Spanish');
});

test('when the languages are taken away, the choice a visitor made before does nothing', async () => {
	assert.equal((await owner.form(`${SETTINGS}?/offer`, { own: 'en' })).type, 'success');
	const page = await visit('/', { cookie: 'lang=es', 'accept-language': 'es' });
	assert.equal(htmlLang(page), 'en');
	assert.doesNotMatch(page.body, /class="languages/);
});
