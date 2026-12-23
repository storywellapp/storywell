// What other library and museum systems may collect, and what the item page says
// about itself. Every request here is made as a stranger unless it says so.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { anonymous, ORIGIN } from '../support/client.mjs';
import { HARBOR, sql as runSql, steward } from '../support/helpers.mjs';

const visitor = anonymous();
const HOST = new URL(ORIGIN).hostname;
const LOTS = 'iiifcollection000001';
// The database command holds this process up. The pause lets it notice any
// connection the server closed meanwhile, or the next request would fail on it.
const sql = async (command) => {
	const rows = runSql(command);
	await new Promise((resolve) => setTimeout(resolve, 200));
	return rows;
};
const open = (sites, id = HARBOR) => sql(`UPDATE collection SET embed_sites = '${JSON.stringify(sites)}' WHERE id = '${id}'`);
const json = async (path, person = visitor) => {
	const { status, body, response } = await person.text(path);
	return { status, response, data: status === 200 ? JSON.parse(body) : null };
};
const oai = async (query) => (await visitor.text(`/oai?${query}`)).body;
const errorOf = (body) => body.match(/<error code="(\w+)"/)?.[1] ?? null;

// Like assert.match, without printing the whole page when it fails.
const has = (text, pattern, why = '') => assert.ok(pattern.test(text), `${pattern} is missing. ${why}`);
const lacks = (text, pattern, why = '') => assert.ok(!pattern.test(text), `${text.match(pattern)?.[0]} should not be there. ${why}`);

const HIDDEN = ['HS-0090', 'HS-0091', 'HS-0092', 'HS-0093', 'HS-0094', 'HS-0006'];
const SENTINELS = /SENTINEL|appears only for|is not published yet|must not reach/;

after(async () => {
	await open([]);
	await sql(`DELETE FROM item WHERE collection_id = '${LOTS}'; DELETE FROM exhibit WHERE id = 'iiifexhibit000000001'; DELETE FROM harvested; DELETE FROM collection WHERE id = '${LOTS}'`);
});

test('manifests: a collection has none until its stewards allow any website', async () => {
	for (const sites of [[], ['https://museum.example']]) {
		await open(sites);
		for (const path of ['/iiif/HS-0001/manifest.json', '/iiif/collection/harbor-street-mill', '/iiif/file/demothum000000000001/thumbnail.png', '/iiif/HS-0011/captions/demofileinterview001'])
			assert.equal((await visitor.get(path)).status, 404, `${path} with ${JSON.stringify(sites)}`);
		lacks((await visitor.text('/i/HS-0001')).body, /manifest\.json/);
	}
	await open(['*']);
	const { status, response, data } = await json('/iiif/HS-0001/manifest.json');
	assert.equal(status, 200);
	assert.equal(data.type, 'Manifest');
	assert.equal(data.id, `${ORIGIN}/iiif/HS-0001/manifest.json`);
	assert.equal(response.headers.get('access-control-allow-origin'), '*');
	assert.equal(response.headers.get('cross-origin-resource-policy'), 'cross-origin');
	has(response.headers.get('content-type'), /^application\/ld\+json;\s*profile="http:\/\/iiif\.io\/api\/presentation\/3\/context\.json"/);
	has((await visitor.text('/i/HS-0001')).body, /iiif\/HS-0001\/manifest\.json/);
});

test('manifests: closed, private, draft and withdrawn items look like items that do not exist', async () => {
	const missing = await visitor.text('/iiif/HS-9999/manifest.json');
	assert.equal(missing.status, 404);
	const staff = await steward('IIIF Steward');
	for (const person of [visitor, staff]) {
		for (const accession of HIDDEN) {
			const answer = await person.text(`/iiif/${accession}/manifest.json`);
			assert.equal(answer.status, 404, accession);
			assert.equal(answer.body, missing.body, accession);
		}
	}
	const { data } = await json('/iiif/collection/harbor-street-mill', staff);
	const text = JSON.stringify(data);
	lacks(text, SENTINELS);
	for (const accession of HIDDEN) assert.ok(!text.includes(accession), accession);
	for (const listed of data.items) assert.equal((await visitor.get(listed.id.replace(ORIGIN, ''))).status, 200, listed.id);
});

test('files: the address for viewers gives exactly what a stranger gets on the page', async () => {
	const files = await sql(`SELECT file.id FROM file JOIN item ON item.id = file.item_id WHERE item.collection_id = '${HARBOR}'`);
	assert.ok(files.length > 10);
	let shown = 0;
	for (const { id } of files) {
		const [page, viewer] = [await visitor.get(`/file/${id}/x`), await visitor.get(`/iiif/file/${id}/x`)];
		assert.equal(viewer.status, page.status, id);
		if (page.status !== 200) continue;
		shown += 1;
		assert.equal(viewer.headers.get('etag'), page.headers.get('etag'), id);
		assert.equal(viewer.headers.get('access-control-allow-origin'), '*');
		assert.equal(page.headers.get('access-control-allow-origin'), null, 'the ordinary address stays closed to other websites');
		await Promise.all([page.arrayBuffer(), viewer.arrayBuffer()]);
	}
	assert.ok(shown > 5);
});

test('interviews: a viewer gets the public recording and only the open lines', async () => {
	const { data } = await json('/iiif/HS-0011/manifest.json');
	const canvas = data.items[0];
	const body = canvas.items[0].items[0].body;
	assert.equal(body.type, 'Sound');
	has(body.id, /lena-sayles-public\.m4a$/);
	assert.ok(Math.abs(canvas.duration - 66.8) < 0.2);
	const captions = await visitor.text(canvas.annotations[0].items[0].body.id.replace(ORIGIN, ''));
	has(captions.body, /^WEBVTT/);
	const lines = await sql(`SELECT body, restricted FROM cue WHERE item_id = (SELECT id FROM item WHERE accession = 'HS-0011')`);
	const plain = captions.body.replaceAll('&amp;', '&');
	assert.ok(lines.some((line) => line.restricted));
	for (const line of lines) assert.equal(plain.includes(line.body.slice(0, 40)), !line.restricted, line.body);

	// Words written by software that nobody has checked are not handed out.
	const [was] = await sql(`SELECT text_source, text_checked_at, text_checked_ms FROM file WHERE id = 'demofileinterview001'`);
	await sql(`UPDATE file SET text_source = 'machine', text_checked_at = NULL, text_checked_ms = NULL WHERE id = 'demofileinterview001'`);
	assert.equal((await visitor.get('/iiif/HS-0011/captions/demofileinterview001')).status, 404);
	assert.equal((await json('/iiif/HS-0011/manifest.json')).data.items[0].annotations, undefined);
	await sql(`UPDATE file SET text_source = '${was.text_source}', text_checked_at = ${was.text_checked_at}, text_checked_ms = ${was.text_checked_ms} WHERE id = 'demofileinterview001'`);
});

test('collections and exhibits: many items come a hundred at a time, and none is missed', async () => {
	const image = (await sql(`SELECT sha256 FROM blob WHERE mime = 'image/png' LIMIT 1`))[0].sha256;
	const numbers = `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 230)`;
	await sql(
		`INSERT INTO collection (id, slug, prefix, title, embed_sites, created_at) VALUES ('${LOTS}', 'many-pictures', 'MP', 'Many Pictures', '["*"]', 1);
		INSERT INTO item (id, collection_id, accession, title, kind, status, record_access, file_access, created_at, updated_at, published_at)
		${numbers} SELECT printf('iiifitem%012d', i), '${LOTS}', printf('MP-%04d', i), 'Picture ' || i, 'photograph', 'published', 'public', 'public', 1, 1700000000000 + i * 86400000, 1700000000000 FROM n;
		INSERT INTO file (id, item_id, sha256, name, created_at) ${numbers} SELECT printf('iiiffile%012d', i), printf('iiifitem%012d', i), '${image}', 'a.png', 1 FROM n;
		INSERT INTO exhibit (id, collection_id, slug, title, status, created_at, updated_at, published_at) VALUES ('iiifexhibit000000001', '${LOTS}', 'three', 'Three pictures', 'published', 1, 1, 1);
		INSERT INTO exhibit_block (id, exhibit_id, sort, kind) VALUES ('iiifblock00000000001', 'iiifexhibit000000001', 1, 'gallery');
		INSERT INTO exhibit_entry (block_id, sort, item_id) VALUES ('iiifblock00000000001', 1, 'iiifitem000000000009'), ('iiifblock00000000001', 2, 'iiifitem000000000003'), ('iiifblock00000000001', 3, 'demoitem000000000092')`.replaceAll('\n', ' ')
	);
	const { data } = await json('/iiif/collection/many-pictures');
	assert.equal(data.items.length, 3);
	const seen = [];
	for (const part of data.items) {
		assert.equal(part.type, 'Collection');
		const page = (await json(part.id.replace(ORIGIN, ''))).data;
		seen.push(...page.items.map((entry) => entry.id));
	}
	assert.equal(seen.length, 230);
	assert.equal(new Set(seen).size, 230);
	for (const page of ['0', '4', 'x', '1.5']) assert.equal((await visitor.get(`/iiif/collection/many-pictures/${page}`)).status, 404, page);

	const exhibit = await json('/iiif/exhibit/many-pictures/three');
	assert.deepEqual(exhibit.data.items.map((entry) => entry.label.none[0]), ['Picture 9', 'Picture 3'], 'in the order shown, without the closed one');
	await sql(`UPDATE exhibit SET status = 'draft' WHERE id = 'iiifexhibit000000001'`);
	assert.equal((await visitor.get('/iiif/exhibit/many-pictures/three')).status, 404);
});

test('harvesting: mistakes are answered the way the protocol says', async () => {
	const cases = {
		'': 'badVerb',
		'verb=Nonsense': 'badVerb',
		'verb=Identify&verb=Identify': 'badVerb',
		'verb=Identify&set=x': 'badArgument',
		'verb=ListRecords': 'badArgument',
		'verb=ListRecords&metadataPrefix=oai_dc&from=2026-02-30': 'badArgument',
		'verb=ListRecords&metadataPrefix=oai_dc&from=2026-01-01&until=2026-01-02T00:00:00Z': 'badArgument',
		'verb=ListRecords&metadataPrefix=oai_dc&from=2026-02-01&until=2026-01-01': 'badArgument',
		'verb=ListRecords&metadataPrefix=oai_dc&resumptionToken=x': 'badArgument',
		'verb=ListRecords&resumptionToken=x': 'badResumptionToken',
		'verb=ListRecords&metadataPrefix=mods': 'cannotDisseminateFormat',
		'verb=ListRecords&metadataPrefix=oai_dc&set=no-such-set': 'noRecordsMatch',
		'verb=ListIdentifiers&metadataPrefix=oai_dc&until=1999-01-01': 'noRecordsMatch',
		'verb=ListMetadataFormats&identifier=oai:nowhere:x': 'idDoesNotExist',
		[`verb=GetRecord&metadataPrefix=oai_dc&identifier=oai:${HOST}:HS-0090`]: 'idDoesNotExist'
	};
	for (const [query, code] of Object.entries(cases)) assert.equal(errorOf(await oai(query)), code, query);
	const posted = await fetch(`${ORIGIN}/oai`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'verb=Identify' });
	assert.equal(posted.status, 200);
	has(await posted.text(), /<deletedRecord>persistent<\/deletedRecord>/);
});

test('harvesting: a long list comes in parts, with every record once', async () => {
	for (const prefix of ['oai_dc', 'oai_qdc']) {
		const seen = [];
		let body = await oai(`verb=ListRecords&metadataPrefix=${prefix}&set=many-pictures`);
		has(body, /<resumptionToken completeListSize="230" cursor="0">/);
		for (let part = 0; part < 10; part++) {
			seen.push(...[...body.matchAll(/<identifier>oai:[^:]+:(MP-\d+)</g)].map((match) => match[1]));
			const token = body.match(/<resumptionToken[^>]*>([^<]+)</)?.[1];
			if (!token) break;
			body = await oai(`verb=ListRecords&resumptionToken=${token}`);
		}
		has(body, /<resumptionToken completeListSize="230" cursor="200"\/>/, 'the last part says that it is the last');
		assert.equal(seen.length, 230);
		assert.equal(new Set(seen).size, 230);
	}
	const day = (i) => new Date(1700000000000 + i * 86400000).toISOString().slice(0, 10);
	const some = await oai(`verb=ListIdentifiers&metadataPrefix=oai_dc&set=many-pictures&from=${day(10)}&until=${day(12)}`);
	assert.deepEqual([...some.matchAll(/MP-\d+/g)].map(String), ['MP-0010', 'MP-0011', 'MP-0012'], 'both ends of a range are included');
});

test('harvesting: a record says what the Digital Library of Georgia asks for', async () => {
	const body = await oai(`verb=GetRecord&metadataPrefix=oai_qdc&identifier=oai:${HOST}:HS-0002`);
	for (const line of [
		'<dc:title>', '<dc:creator>', '<dc:subject>', '<dcterms:created>1903-03-18</dcterms:created>', '<dc:type>Text</dc:type>', '<dc:format>application/pdf</dc:format>',
		'<dcterms:spatial>', '<dcterms:provenance>', '<dcterms:isPartOf>', `<dc:identifier>${ORIGIN}/i/HS-0002</dc:identifier>`, `<dcterms:hasFormat>${ORIGIN}/file/`,
		'<dc:rights>http://rightsstatements.org/vocab/'
	]) assert.ok(body.includes(line), line);
});

test('harvesting: whoever collected a record is told when it goes, and never why or what it was', async () => {
	const all = `verb=ListRecords&metadataPrefix=oai_dc&set=many-pictures`;
	const get = (accession) => oai(`verb=GetRecord&metadataPrefix=oai_dc&identifier=oai:${HOST}:${accession}`);
	await sql(`UPDATE item SET record_access = 'stewards', file_access = 'stewards' WHERE accession = 'MP-0001'; UPDATE item SET status = 'draft' WHERE accession = 'MP-0002'; UPDATE item SET status = 'withdrawn', updated_at = ${Date.now()}, withdrawn_at = ${Date.now()}, tombstone = 'The family asked.' WHERE accession = 'MP-0003'; DELETE FROM item WHERE accession = 'MP-0004'`);
	const today = new Date().toISOString().slice(0, 10);
	const changed = await oai(`${all}&from=${today}`);
	for (const accession of ['MP-0001', 'MP-0002', 'MP-0003', 'MP-0004']) {
		has(changed, new RegExp(`<header status="deleted"><identifier>oai:${HOST}:${accession}<`), accession);
		const record = await get(accession);
		has(record, /status="deleted"/, accession);
		lacks(record, /<metadata>|Picture \d|family asked/, accession);
	}
	lacks(changed, /Picture \d|family asked/);

	await sql(`UPDATE item SET record_access = 'public' WHERE accession = 'MP-0001'`);
	has(await oai(`${all}&from=${today}`), /Picture 1</, 'one that comes back is collected again');

	const everything = await oai('verb=ListIdentifiers&metadataPrefix=oai_dc');
	for (const accession of ['HS-0090', 'HS-0091', 'HS-0093']) assert.ok(!everything.includes(accession), `${accession} was never public, so it is never mentioned`);
});

test('harvesting: a collection taken off the list is announced as gone', async () => {
	await sql(`UPDATE collection SET listed = 0 WHERE id = '${LOTS}'`);
	const body = await oai(`verb=GetRecord&metadataPrefix=oai_dc&identifier=oai:${HOST}:MP-0100`);
	has(body, /status="deleted"/);
	lacks(body, /many-pictures|Picture 100/);
	await sql(`UPDATE collection SET listed = 1 WHERE id = '${LOTS}'`);
	has(await oai(`verb=GetRecord&metadataPrefix=oai_dc&identifier=oai:${HOST}:MP-0100`), /Picture 100</);
});

test('catalog.csv: kind of file, web address of the rights statement and a small picture', async () => {
	const { body } = await visitor.text('/c/harbor-street-mill/catalog.csv');
	const [head, first] = body.replace(/^\uFEFF/, '').split(/\r?\n/);
	has(head, /^identifier,.*,url,subject,format,rights_uri,thumbnail,object_number,series/);
	has(first, /"application\/pdf","http:\/\/rightsstatements\.org\/vocab\/[^"]+","http[^"]+\/file\//);
	lacks(body, SENTINELS);
});

test('item page: it describes itself to search engines and link previews only when anyone may see it', async () => {
	const { body, response } = await visitor.text('/i/HS-0011');
	const data = JSON.parse(body.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
	assert.equal(data.url, `${ORIGIN}/i/HS-0011`);
	has(body, /<meta property="og:title" content="Interview with Lena Sayles"/);
	has(body, /Cite this/);
	has(body, /Use this/);
	lacks(body.match(/<main[\s\S]*<\/main>/)[0], / on(load|error|click)=/, 'no scripts written into the HTML');
	assert.ok(response.headers.get('content-security-policy'));

	// A closed file is never pictured, and a private record says nothing at all.
	const closed = (await visitor.text('/i/HS-0092')).body;
	lacks(closed, /og:image/);
	const staff = await steward('IIIF Page Steward');
	const draft = (await staff.text('/i/HS-0090')).body;
	has(draft, /SENTINEL-TITLE/);
	lacks(draft, /og:title|ld\+json/);
});

test('item page: pictures can be seen, turned to and opened without JavaScript', async () => {
	await sql(`INSERT INTO file (id, item_id, sha256, name, sort, created_at) SELECT 'iiiffilesecond000001', 'iiifitem000000000010', sha256, 'b.png', 1, 1 FROM file WHERE id = 'iiiffile000000000010'; INSERT INTO file (id, item_id, sha256, name, role, created_at) SELECT 'iiiffilethumb0000001', 'iiifitem000000000010', sha256, 'small.png', 'thumb', 1 FROM file WHERE id = 'iiiffile000000000010'; UPDATE item SET thumb_file_id = 'iiiffilethumb0000001' WHERE id = 'iiifitem000000000010'`);
	const first = (await visitor.text('/i/MP-0010')).body;
	has(first, /<a href="\/file\/iiiffile000000000010\/a\.png"/);
	has(first, /href="\/i\/MP-0010\?page=2"/);
	has((await visitor.text('/i/MP-0010?page=2')).body, /<a href="\/file\/iiiffilesecond000001\/b\.png"/);
	has(first, /<meta property="og:image" content="[^"]+iiiffilethumb0000001/);
	await sql(`UPDATE item SET content_note = 'Shows an injury.' WHERE accession = 'MP-0010'`);
	const noted = (await visitor.text('/i/MP-0010')).body;
	lacks(noted, /og:image/, 'a picture with a warning is not sent ahead of the warning');
	has(noted, /Shows an injury\./);
	has(noted, /<summary/);
});
