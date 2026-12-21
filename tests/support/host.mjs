// A stand-in for a museum's own website: a different address from the archive,
// serving the pages in tests/fixtures/host. Run it by hand to look at them:
//   node tests/support/host.mjs 8953 http://localhost:8853

import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const PAGES = new URL('../fixtures/host/', import.meta.url);

export function startHost(port, archive) {
	const server = createServer((request, response) => {
		const name = new URL(request.url, 'http://host').pathname.slice(1) || 'plain.html';
		if (!/^[a-z-]+\.html$/.test(name)) return response.writeHead(404).end();
		let page;
		try {
			page = readFileSync(new URL(name, PAGES), 'utf8').replaceAll('ARCHIVE', name === 'down.html' ? 'http://localhost:9' : archive);
		} catch {
			return response.writeHead(404).end();
		}
		const headers = { 'content-type': 'text/html; charset=utf-8' };
		// What a careful website might send: nothing from anywhere but the archive.
		if (name === 'strict.html') {
			headers['content-security-policy'] =
				`default-src 'none'; style-src 'self' 'nonce-host'; script-src ${archive}; connect-src ${archive}; img-src ${archive}; media-src ${archive}; base-uri 'none'`;
		}
		response.writeHead(200, headers).end(page);
	});
	return new Promise((resolve) => server.listen(port, () => resolve(server)));
}

if (process.argv[1]?.endsWith('host.mjs')) {
	const [port = '8953', archive = 'http://localhost:8853'] = process.argv.slice(2);
	await startHost(Number(port), archive);
	console.log(`http://localhost:${port}`);
}
