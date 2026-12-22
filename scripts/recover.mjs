#!/usr/bin/env node
// For when everyone is locked out. Run this as the holder of the Cloudflare
// account. It prints a one-day link that lets the owner make a new passkey.
//
//   npm run recover -- --url https://your-archive.example

import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';

const index = process.argv.indexOf('--url');
const url = index === -1 ? null : process.argv[index + 1]?.replace(/\/$/, '');
if (!url) {
	console.error('Usage: npm run recover -- --url https://your-archive.example');
	process.exit(2);
}

const token = randomBytes(32).toString('base64url');
const hash = createHash('sha256').update(token).digest('hex');
const now = Date.now();
const sql = `INSERT INTO invite (token_hash, id, kind, label, member_id, created_at, expires_at)
	SELECT '${hash}', '${hash.slice(0, 22)}', 'recover', 'Make a new passkey', id, ${now}, ${now + 86400000}
	FROM member WHERE is_owner = 1 AND disabled_at IS NULL ORDER BY created_at LIMIT 1`;

try {
	execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--remote', '--command', sql], { stdio: ['ignore', 'ignore', 'inherit'] });
} catch {
	console.error(`
That did not work, and nothing was changed. Check two things, then try again:

  - You are in a copy of this archive's own code, downloaded from its GitHub
    repository. Its wrangler.jsonc names the right archive.
  - You are signed in to the Cloudflare account that owns the archive. To sign
    in, run: npx wrangler login
`);
	process.exit(1);
}
console.log(`\nOpen this link within a day. It works once:\n\n  ${url}/join/${token}\n`);
