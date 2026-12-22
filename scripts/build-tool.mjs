#!/usr/bin/env node
// Writes bin/storywell.mjs, the one-file tool that copies an archive and checks
// a copy, from tools/storywell.ts and the parts it shares with the app.
//
//   npm run build:tool          write it
//   npm run build:tool -- --check   say whether it is up to date
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { rolldown } from 'rolldown';

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));

const HEAD = `#!/usr/bin/env node
// Copies a Storywell archive to your computer, and checks a copy. It is one file
// with no dependencies, so it keeps working long after the app has changed.
// Every archive hands out this file, at /storywell.mjs.
//
//   node storywell.mjs export --from https://archive.example --key KEY --to my-archive
//   node storywell.mjs verify my-archive
//
// Made from tools/storywell.ts by \`npm run build:tool\`. Change that instead.
`;

export async function buildTool() {
	const bundle = await rolldown({ input: at('tools/storywell.ts'), platform: 'node', treeshake: true });
	const { output } = await bundle.generate({ format: 'esm' });
	// The bundler names the files it joined by where they are on this computer.
	return HEAD + output[0].code.replace(/^\/\/#(region|endregion).*\n/gm, '');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const code = await buildTool();
	if (process.argv.includes('--check')) {
		if (readFileSync(at('bin/storywell.mjs'), 'utf8') === code) process.exit(0);
		console.error('bin/storywell.mjs is out of date. Run: npm run build:tool');
		process.exit(1);
	}
	writeFileSync(at('bin/storywell.mjs'), code);
	console.log(`Wrote bin/storywell.mjs, ${Math.round(code.length / 1024)} KB`);
}
