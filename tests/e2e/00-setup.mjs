// Sets the archive up when only some of the test files are run.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Person } from '../support/client.mjs';

test('setup: create the archive', async () => {
	const result = await new Person('Olive Owner').setup('The Test Archive', 'Family Papers');
	assert.equal(result.status, 200, JSON.stringify(result.data));
});
