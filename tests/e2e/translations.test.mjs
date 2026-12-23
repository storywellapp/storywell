// The archive's own words in another language: who may write and publish them,
// that a draft is never seen, and that a translation shows only where exactly
// the words it was made from would have been.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { anonymous, fetch, ORIGIN } from '../support/client.mjs';
import { HARBOR, member, sql, steward } from '../support/helpers.mjs';
import { selfHosted } from '../support/server.mjs';

const visitor = anonymous();
let ada;
let ben;
let cal;
let owner;
const ITEM = 'demoitem000000000001';
const TOUR = '/c/harbor-street-mill/tours/canal-row-walk';
let item;
let tour;

const inSpanish = async (path) => (await (await fetch(`${ORIGIN}${path}`, { headers: { cookie: 'lang=es' } })).text()).replaceAll('&quot;', '"');
const page = (kind, id) => `/desk/translations/${kind}/${id}`;
const put = (person, action, kind, id, words = {}, more = {}) =>
	person.form(`${page(kind, id)}?/${action}`, { lang: 'es', original: Object.keys(words), words: Object.values(words), ...more });
const row = (column, id) => sql(`SELECT * FROM translation WHERE ${column} = '${id}' AND lang = 'es'`)[0];
const parts = (id) => sql(`SELECT original, words, unread FROM translation_part WHERE translation_id = '${id}' ORDER BY original`);
const drafting = (person, kind, id, body = {}) =>
	fetch(`${ORIGIN}/desk/api/helpers/translate/${kind}/${id}`, { method: 'POST', headers: person.headers({ origin: ORIGIN, 'content-type': 'application/json' }), body: JSON.stringify({ in: 'es', ...body }) }).then(async (response) => ({ status: response.status, data: await response.json().catch(() => ({})) }));
const helper = (jobs) => ada.form('/desk/settings/helpers?/save', { collection: HARBOR, read: '', describe: '', suggest: '', decide: '', translate: '', ...jobs, limit: '300' });

before(async () => {
	ada = await steward('Ada Translator');
	ben = await steward('Ben Translator');
	cal = await member('Cal Translator', { roles: [{ collectionId: HARBOR, role: 'contributor' }] });
	owner = await member('Olive Translator', { circles: [] });
	sql("UPDATE member SET is_owner = 1 WHERE name = 'Olive Translator'");
	assert.equal((await owner.form('/desk/settings/languages?/offer', { offered: ['es', 'fr'], own: 'en' })).type, 'success');
	item = sql(`SELECT * FROM item WHERE status = 'published' AND record_access = 'public' AND collection_id = '${HARBOR}' AND summary != '' AND language = 'en' AND id NOT IN (SELECT item_id FROM interview) ORDER BY id LIMIT 1`)[0];
	tour = sql("SELECT * FROM tour WHERE slug = 'canal-row-walk'")[0];
	assert.ok(item && tour, ITEM);
});
after(async () => {
	sql('DELETE FROM translation');
	await helper({});
	await owner.form('/desk/settings/languages?/offer', { own: 'en' });
});

test('translations: only people who work on the collection can open them', async () => {
	assert.equal((await visitor.get(page('item', item.id))).status, 303);
	const stranger = await member('Stranger Translator', { circles: [] });
	assert.notEqual((await stranger.get(page('item', item.id))).status, 200);
	assert.equal((await cal.get(page('item', item.id))).status, 200);
	assert.equal((await cal.get(page('collection', HARBOR))).status, 404, 'the words about a collection are for its stewards');
	assert.equal((await ada.get(page('person', 'x'))).status, 404);
	assert.equal((await ada.get(page('item', 'nothing'))).status, 404);
	const closed = sql(`SELECT id FROM item WHERE collection_id = '${HARBOR}' AND record_access = 'stewards' LIMIT 1`)[0];
	assert.equal((await cal.get(page('item', closed.id))).status, 404, 'a contributor cannot read a closed record here either');
	const list = await ada.text('/desk/translations?in=es');
	assert.equal(list.status, 200);
	assert.match(list.body, /Not begun/);
	assert.match(list.body, new RegExp(closed.id));
	assert.doesNotMatch((await cal.text('/desk/translations?in=es')).body, new RegExp(`${closed.id}|/translation/collection/`), 'and does not see its title in the list');
});

test('translations: a draft is not seen, and a second steward publishes it', async () => {
	const saved = await put(cal, 'save', 'item', item.id, { [item.title]: 'TITULO UNO', [item.summary]: 'RESUMEN UNO' });
	assert.equal(saved.type, 'success', JSON.stringify(saved.value));
	assert.equal(saved.value.changed, 2);
	let page = await inSpanish(`/i/${item.accession}`);
	assert.doesNotMatch(page, /TITULO UNO|RESUMEN UNO|Traducido por el archivo/);

	assert.equal((await put(cal, 'send', 'item', item.id)).type, 'success');
	assert.equal(row('item_id', item.id).status, 'review', 'a contributor hands it over');
	assert.notEqual((await put(cal, 'save', 'item', item.id, { [item.title]: 'OTRO' })).type, 'success', 'and cannot change it after that');
	assert.notEqual((await put(cal, 'approve', 'item', item.id, {}, { seen: '0' })).type, 'success');
	assert.match((await ada.text('/desk')).body, new RegExp(`/desk/translations/item/${item.id}\\?in=es`), 'it waits in the Queue');

	const stale = await put(ada, 'approve', 'item', item.id, {}, { seen: '99' });
	assert.equal(stale.type, 'failure');
	const { revision } = row('item_id', item.id);
	assert.equal((await put(ada, 'approve', 'item', item.id, {}, { seen: String(revision) })).type, 'success');

	page = await inSpanish(`/i/${item.accession}`);
	assert.match(page, /<h1[^>]*>TITULO UNO<\/h1>/);
	assert.doesNotMatch(page.match(/<h1[^>]*>TITULO UNO/)[0], /lang=/, 'it is in the language of the page now');
	assert.match(page, /RESUMEN UNO/);
	assert.match(page, /Traducido por el archivo/);
	const finds = async (q) => (await inSpanish(`/search?q=${encodeURIComponent(q)}`)).includes(`data-item="${item.accession}"`);
	assert.match(await inSpanish('/search?q=TITULO'), /<strong[^>]*>TITULO UNO<\/strong>/, 'a list shows it too');
	assert.ok(await finds('título'), 'with or without the marks on its letters');
	assert.ok(await finds('resumen'), 'and by the words of its summary');
	assert.match(await inSpanish('/search/quick?q=resumen'), /"title":"TITULO UNO"/, 'and while typing');
	assert.ok(!(await visitor.text('/search?q=resumen')).body.includes(`data-item="${item.accession}"`), 'an English visitor does not find words they would not see');
	const original = await inSpanish(`/i/${item.accession}?words=original`);
	assert.doesNotMatch(original, /TITULO UNO/);
	assert.match(original, /Ver la traducción/);
	assert.doesNotMatch((await visitor.text(`/i/${item.accession}`)).body, /TITULO UNO/, 'an English visitor reads the English');
	assert.doesNotMatch(await inSpanish(`/embed/v1/show?path=/i/${item.accession}`), /TITULO UNO/, 'other websites show what was written');
});

test('translations: changing one takes it out of view, and a changed original leaves its translation behind', async () => {
	const changed = await put(ada, 'save', 'item', item.id, { [item.title]: 'TITULO DOS' });
	assert.equal(changed.value.movedToReview, true);
	assert.doesNotMatch(await inSpanish(`/i/${item.accession}`), /TITULO/);
	assert.ok(!(await inSpanish('/search?q=resumen')).includes(`data-item="${item.accession}"`), 'and search no longer finds it by them');
	assert.equal((await put(ada, 'approve', 'item', item.id, {}, { seen: String(row('item_id', item.id).revision) })).type, 'failure', 'nobody approves their own change');
	assert.equal((await put(ben, 'approve', 'item', item.id, {}, { seen: String(row('item_id', item.id).revision) })).type, 'success');
	assert.match(await inSpanish(`/i/${item.accession}`), /TITULO DOS/);

	sql(`UPDATE item SET summary = 'A name was taken out here.' WHERE id = '${item.id}'`);
	const page = await inSpanish(`/i/${item.accession}`);
	assert.match(page, /TITULO DOS/);
	assert.match(page, /A name was taken out here\./);
	assert.doesNotMatch(page, /RESUMEN UNO/, 'the translation of the old words is gone with them');
	assert.match((await ada.text(`/desk/translations/item/${item.id}?in=es`)).body, /has changed since/);
	sql(`UPDATE item SET summary = '${item.summary.replaceAll("'", "''")}' WHERE id = '${item.id}'`);
});

test('translations: Chinese is found from the middle of a phrase, and only by the words the record still has', async () => {
	assert.equal((await owner.form('/desk/settings/languages?/offer', { offered: ['es', 'zh-Hans'], own: 'en' })).type, 'success');
	const inChinese = async (q) => (await (await fetch(`${ORIGIN}/search?q=${encodeURIComponent(q)}`, { headers: { cookie: 'lang=zh-Hans' } })).text()).includes(`data-item="${item.accession}"`);
	const words = { lang: 'zh-Hans' };
	assert.equal((await put(ada, 'send', 'item', item.id, { [item.title]: '港口街工厂的工资簿', [item.summary]: '一八九三年的工人名单' }, words)).type, 'success');
	assert.ok(!(await inChinese('工资')), 'not before it is published');
	const [{ revision }] = sql(`SELECT revision FROM translation WHERE item_id = '${item.id}' AND lang = 'zh-Hans'`);
	assert.equal((await put(ben, 'approve', 'item', item.id, {}, { ...words, seen: String(revision) })).type, 'success');
	assert.ok(await inChinese('工资'));
	assert.ok(await inChinese('工人名单'));
	assert.ok(!(await inSpanish(`/search?q=${encodeURIComponent('工资')}`)).includes(`data-item="${item.accession}"`), 'only for those who read in it');
	sql(`UPDATE item SET summary = 'Changed.' WHERE id = '${item.id}'`);
	assert.ok(!(await inChinese('工人名单')), 'words that were taken out are not found by their translation');
	sql(`UPDATE item SET summary = '${item.summary.replaceAll("'", "''")}', record_access = 'stewards', file_access = 'stewards' WHERE id = '${item.id}'`);
	assert.ok(!(await inChinese('工资')), 'a closed record is not found');
	sql(`UPDATE item SET record_access = '${item.record_access}', file_access = '${item.file_access}' WHERE id = '${item.id}'`);
	assert.equal((await owner.form('/desk/settings/languages?/offer', { offered: ['es', 'fr'], own: 'en' })).type, 'success');
});

test('translations: a withdrawn or closed record says nothing, in any language', async () => {
	for (const change of ["record_access = 'stewards', file_access = 'stewards'", "status = 'withdrawn'"]) {
		sql(`UPDATE item SET ${change} WHERE id = '${item.id}'`);
		assert.ok(!(await inSpanish('/search?q=resumen')).includes(`data-item="${item.accession}"`), `${change}: search does not find it`);
		for (const path of [`/i/${item.accession}`, '/browse', '/', `/search?q=TITULO`]) assert.doesNotMatch(await inSpanish(path), /TITULO DOS|RESUMEN UNO/, `${change} at ${path}`);
		sql(`UPDATE item SET record_access = '${item.record_access}', file_access = '${item.file_access}', status = 'published' WHERE id = '${item.id}'`);
	}
	assert.match(await inSpanish(`/i/${item.accession}`), /TITULO DOS/);
});

test('translations: a tour is translated stop by stop, on every page of it', async () => {
	const stop = sql(`SELECT title, body FROM tour_stop WHERE tour_id = '${tour.id}' ORDER BY sort LIMIT 1`)[0];
	await put(ada, 'send', 'tour', tour.id, { [tour.title]: 'PASEO', [stop.body]: 'Junto al **canal**.' });
	assert.equal((await put(ben, 'approve', 'tour', tour.id, {}, { seen: String(row('tour_id', tour.id).revision) })).type, 'success');
	for (const path of [TOUR, `${TOUR}/walk`, `${TOUR}/paper`, `${TOUR}/1`]) assert.match(await inSpanish(path), /PASEO|<strong>canal<\/strong>/, path);
	assert.match(await inSpanish('/c/harbor-street-mill/places'), /PASEO/);
	assert.equal((await put(ada, 'takeDown', 'tour', tour.id)).type, 'success');
	assert.doesNotMatch(await inSpanish(TOUR), /PASEO/);
});

test('translations: a draft by software is off until a steward turns it on, and marked until a person has read it', { skip: selfHosted && 'Workers AI is not there on a computer of your own' }, async () => {
	const other = sql(`SELECT * FROM item WHERE status = 'published' AND record_access = 'public' AND deposit_id IS NULL AND collection_id = '${HARBOR}' AND summary != '' AND id != '${item.id}' AND id NOT IN (SELECT item_id FROM interview) ORDER BY id LIMIT 1`)[0];
	assert.equal((await drafting(ada, 'item', other.id)).status, 403);
	assert.equal((await helper({ translate: 'cloudflare' })).type, 'success');
	assert.equal((await drafting(cal, 'item', other.id)).status, 403, 'a contributor cannot send anything');
	assert.equal((await drafting(ada, 'item', other.id, { in: 'ko' })).status, 400, 'only a language that is offered');
	const did = await drafting(ada, 'item', other.id);
	assert.equal(did.status, 200, JSON.stringify(did.data));
	const kept = row('item_id', other.id);
	assert.equal(kept.status, 'draft');
	assert.ok(parts(kept.id).every((part) => part.unread === 1 && part.words === `ES ${part.original}`));
	assert.doesNotMatch(await inSpanish(`/i/${other.accession}`), /ES /);
	assert.match((await ada.text(`${page('item', other.id)}?in=es`)).body, /Written by software/);

	await put(ada, 'save', 'item', other.id, { [other.title]: 'A MANO' });
	assert.equal(parts(kept.id).find((part) => part.original === other.title).unread, 0, 'what a person typed is theirs');
	await put(ada, 'send', 'item', other.id);
	assert.ok(parts(kept.id).every((part) => part.unread === 0));
	await put(ben, 'approve', 'item', other.id, {}, { seen: String(row('item_id', other.id).revision) });
	assert.match(await inSpanish(`/i/${other.accession}`), /A MANO/);

	// Something new in the original, drafted again, takes the whole translation back to a draft.
	sql(`UPDATE item SET content_note = 'LEAVE THIS OUT', description = 'Something new.' WHERE id = '${other.id}'`);
	const again = await drafting(ada, 'item', other.id);
	assert.deepEqual([again.data.drafted, again.data.left], [1, 1], 'a text the model left out stays without a translation');
	assert.notEqual(row('item_id', other.id).status, 'published');
	sql(`UPDATE item SET content_note = '${other.content_note.replaceAll("'", "''")}', description = '${other.description.replaceAll("'", "''")}' WHERE id = '${other.id}'`);

	sql(`UPDATE item SET record_access = 'stewards' WHERE id = '${other.id}'`);
	sql(`DELETE FROM translation WHERE item_id = '${other.id}'`);
	assert.equal((await drafting(ada, 'item', other.id)).status, 409, 'something that is not open is asked about first');
	assert.equal((await drafting(ada, 'item', other.id, { sure: 'Cloudflare' })).status, 200);
	sql(`UPDATE item SET record_access = 'public' WHERE id = '${other.id}'`);
	const history = sql("SELECT detail FROM event WHERE action = 'translation.drafted_by_software' ORDER BY seq DESC LIMIT 1")[0].detail;
	assert.match(history, /Cloudflare/);
	assert.doesNotMatch(history, /ES /, 'the history has none of the words');
});
