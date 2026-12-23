// Checks a running Storywell from outside, the way a new owner would meet it:
//   node tests/smoke.mjs claim http://localhost:8080 THE-SETUP-KEY
//   node tests/smoke.mjs after http://localhost:8080      after a restart: is it all still there?

import assert from 'node:assert/strict';

const [step, origin, key] = process.argv.slice(2);
process.env.STORYWELL_URL = origin;
if (key) process.env.SETUP_KEY = key;
const { Person, anonymous } = await import('./support/client.mjs');

const visitor = anonymous();
for (let tries = 0; ; tries++) {
	const up = await fetch(`${origin}/robots.txt`).then((r) => r.ok, () => false);
	if (up) break;
	assert.ok(tries < 60, 'it never answered');
	await new Promise((resolve) => setTimeout(resolve, 500));
}
if (step === 'claim') {
	assert.equal((await visitor.text('/setup')).status, 200);
	assert.notEqual((await new Person('Mallory').setup('Mine', 'Mine', { key: 'not-the-key' })).status, 200, 'a wrong key must not work');
	const owner = new Person('Olive Owner');
	const made = await owner.setup('The Smoke Test Archive', 'First things');
	assert.equal(made.status, 200, JSON.stringify(made.data));
	assert.equal((await owner.text('/desk')).status, 200);
}
const home = await visitor.text('/');
assert.equal(home.status, 200);
assert.match(home.body, /The Smoke Test Archive/);
assert.match(home.response.headers.get('content-security-policy') ?? '', /default-src/);
const script = home.body.match(/\/_app\/immutable\/[^"']+\.js/)?.[0];
assert.ok(script && (await fetch(origin + script)).ok, 'its own scripts load');
console.log(`${step}: sound`);
