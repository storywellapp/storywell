// Who sees what of a gathering: the limits that nobody can set aside, and the report.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ANONYMOUS, type Viewer } from '../src/lib/server/access.ts';
import { askedFor, gatheringReport, reportCsv } from '../src/lib/server/gathering-report.ts';
import { sharingLimit, sharingLimits } from '../src/lib/server/limits.ts';
import { dayToTime, throughDay, timeToDay, usualAudience } from '../src/lib/shared/gatherings.ts';
// @ts-expect-error plain JavaScript
import { database } from './support/d1.mjs';

const LATER = Date.now() + 9 * 86400000;
function world() {
	const { db, add } = database();
	add('collection', { id: 'c', slug: 'c', prefix: 'C', title: 'C', created_at: 1 });
	for (const id of ['mine', 'other']) add('circle', { id, collection_id: 'c', name: id, created_at: 1 });
	const gathering = (id: string, more = {}) => add('gathering', { id, collection_id: 'c', slug: id, title: id, kind: 'meeting', status: 'published', access: 'public', circle_id: 'mine', created_at: 1, updated_at: 1, ...more });
	const item = (id: string, at: string, more = {}, contribution: Record<string, unknown> | null = null) => {
		add('item', { id, collection_id: 'c', accession: id, title: id, kind: 'photograph', status: 'published', record_access: 'public', file_access: 'public', created_at: 1, updated_at: 1, ...more });
		if (contribution) add('contribution', { id: `by-${id}`, gathering_id: at, created_at: 1, ...contribution });
		add('gathering_item', { gathering_id: at, item_id: id, contribution_id: contribution ? `by-${id}` : null });
	};
	return { db: db as D1Database, add, gathering, item };
}

test('gatherings: nobody opens a thing further than the person who sent it said', async () => {
	const { db, add, gathering, item } = world();
	gathering('g');
	gathering('waits', { wait_until: LATER });
	item('free', 'g');
	item('open', 'g', {}, { widest: 'open' });
	item('group', 'g', { record_access: 'circle' }, { widest: 'group' });
	item('stewards', 'g', { record_access: 'stewards' }, { widest: 'stewards' });
	item('back', 'g', { record_access: 'stewards' }, { widest: 'open', taken_back_at: 5 });
	item('waiting', 'waits', { record_access: 'circle' });
	add('item_circle', { item_id: 'group', circle_id: 'mine', scope: 'record' });
	const ids = ['free', 'open', 'group', 'stewards', 'waiting', 'back'];
	assert.deepEqual([...(await sharingLimits(db, ids)).keys()], ['back'], 'as they are, only the one taken back');
	const wider = await sharingLimits(db, ids, { access: 'public', circles: [] });
	assert.deepEqual([...wider.keys()].sort(), ['back', 'group', 'stewards', 'waiting']);
	assert.match(wider.get('waiting')!, /stay off the public site until/);
	assert.equal(await sharingLimit(db, 'group', { access: 'circle', circles: ['mine'] }), null);
	assert.match((await sharingLimit(db, 'group', { access: 'circle', circles: ['mine', 'other'] }))!, /Another circle/);
	assert.match((await sharingLimit(db, 'stewards', { access: 'circle', circles: ['mine'] }))!, /only the stewards/);
	assert.equal((await sharingLimits(db, [])).size, 0);
});

test('gatherings: a report holds what its reader may see, and one circle is not another', async () => {
	const { db, add, gathering } = world();
	gathering('first', { date_sort: 20260105, series: 'Winter', people_count: 12 });
	gathering('second', { date_sort: 20260301, access: 'circle', circle_id: 'other' });
	gathering('draft', { status: 'draft', people_count: 3 });
	const note = (id: string, kind: string, access: string, more = {}) => add('gathering_note', { id, gathering_id: 'first', kind, body: id, access, status: 'kept', sort: 1, created_at: 1, updated_at: 1, ...more });
	note('learned', 'learned', 'open');
	note('plan', 'plan', 'group');
	note('step', 'next', 'open', { who: 'Ada', due_on: '2026-02-01', settled_at: 5, outcome: 'Done' });
	note('private', 'question', 'stewards');
	note('waiting', 'question', 'open', { status: 'waiting' });
	const steward = { ...ANONYMOUS, memberId: 'm', steward: ['c'] } satisfies Viewer;
	const bodies = async (reader: string, more = {}) => {
		const report = await gatheringReport(db, steward, 'c', { reader, ...more });
		return { report, titles: report.gatherings.map((row) => row.title), notes: report.gatherings.flatMap((row) => row.notes.map((one) => one.body)).sort() };
	};
	const open = await bodies('open');
	assert.deepEqual([open.titles, open.notes], [['first'], ['learned', 'step']]);
	assert.equal(open.report.gatherings[0].notes.find((one) => one.body === 'step')!.who, '', 'strangers do not get who does it');
	assert.deepEqual([open.report.totals.people, open.report.totals.next, open.report.totals.done], [12, 1, 1]);
	const mine = await bodies('mine');
	assert.deepEqual([mine.titles, mine.notes], [['first'], ['learned', 'plan', 'step']]);
	const other = await bodies('other');
	assert.deepEqual([other.titles, other.notes], [['first', 'second'], ['learned', 'step']]);
	assert.equal((await bodies('somebody')).report.reader, 'open', 'a circle that is not here gets what a stranger gets');
	assert.deepEqual((await bodies('open', { from: 20260201 })).titles, []);
	assert.deepEqual((await bodies('open', { series: 'winter', to: 20260131 })).titles, ['first']);
	assert.deepEqual((await bodies('stewards')).titles.sort(), ['draft', 'first', 'second']);
	const csv = reportCsv(mine.report.gatherings);
	assert.equal(csv.trim().split('\r\n').length, 4);
	assert.match(csv, /"Ada","2026-02-01","Yes","Done"/);
});

test('gatherings: a cell in the list cannot be a formula', () => {
	const row = { id: 'x', slug: 'x', title: '=HYPERLINK("x")', kind: 'meeting', date_text: '', date_sort: null, place: '+1', series: '', people_count: null, summary: '', status: 'published', items: 0, notes: [] };
	const line = reportCsv([row as never]).split('\r\n')[1];
	assert.doesNotMatch(line, /(^|,)"?[=+@-]/);
});

test('gatherings: days, and who sees a note to begin with', () => {
	assert.equal(timeToDay(dayToTime('2026-12-27')), '2026-12-27');
	assert.equal(timeToDay(throughDay('2026-12-27')), '2026-12-27');
	for (const wrong of ['', '27/12/2026', '2026-13-45']) assert.equal(dayToTime(wrong), null);
	assert.deepEqual((['learned', 'hope', 'question', 'next', 'plan'] as const).map(usualAudience), ['open', 'open', 'open', 'group', 'group']);
	assert.deepEqual(askedFor(new URL('https://archive.example.org/r?from=2026-01-02&to=x&part-of=%20')), { reader: 'open', from: 20260102, to: undefined, series: undefined });
});
