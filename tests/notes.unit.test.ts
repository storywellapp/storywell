// A picture with a note to read first is never shown before the note.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ANONYMOUS } from '../src/lib/server/access.ts';
import { listItems } from '../src/lib/server/items.ts';
import { itemFor } from '../src/lib/server/stories.ts';
// @ts-expect-error plain JavaScript
import { database } from './support/d1.mjs';

test('notes: lists and stories leave out a picture that has a note to read first', async () => {
	const { db, add } = database();
	add('collection', { id: 'c', slug: 'c', prefix: 'C', title: 'C', created_at: 1 });
	for (const [id, content_note] of [['plain', ''], ['hard', 'Shows a burial.']]) {
		add('blob', { sha256: id, size: 1, mime: 'image/webp' });
		add('item', {
			id, collection_id: 'c', accession: id, title: id, kind: 'photograph', status: 'published', record_access: 'public', file_access: 'public',
			content_note, alt_text: 'What it shows', thumb_file_id: `${id}-thumb`, created_at: 1, updated_at: 1
		});
		add('file', { id: `${id}-thumb`, item_id: id, sha256: id, name: 'thumbnail.webp', role: 'thumb', created_at: 1 });
	}
	const listed = new Map((await listItems(db, ANONYMOUS)).map((item) => [item.id, [item.thumb, item.noted]]));
	assert.deepEqual(listed.get('plain'), ['plain-thumb', 0]);
	assert.deepEqual(listed.get('hard'), [null, 1]);
	const [plain, hard] = await Promise.all([itemFor(db, ANONYMOUS, 'plain'), itemFor(db, ANONYMOUS, 'hard')]);
	assert.deepEqual([plain?.thumb, plain?.noted, plain?.alt], ['plain-thumb', false, 'What it shows']);
	assert.deepEqual([hard?.thumb, hard?.noted, hard?.alt], [null, true, '']);
});
