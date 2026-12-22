// Copies the built site into one page and one folder beside it, so it can be looked at from any address.
//   node website/build.mjs --open && node website/preview.mjs <folder> <name>
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [folder, name] = process.argv.slice(2);
if (!folder || !name) throw new Error('Give a folder and a name.');
const from = join(dirname(fileURLToPath(import.meta.url)), 'dist');
const to = join(folder, name);
rmSync(to, { recursive: true, force: true });
cpSync(from, to, { recursive: true });
const page = readFileSync(join(to, 'index.html'), 'utf8')
	.replace(/(src|href)="\/(objects|fonts|sound|assets|site\.css|site\.js|early\.js|favicon\.svg)/g, `$1="${name}/$2`)
	.replaceAll('href="/#', 'href="#')
	.replaceAll('href="/"', `href="${name}.html"`)
	.replace('<meta property="og:type"', '<meta name="robots" content="noindex, nofollow" />\n<meta property="og:type"');
writeFileSync(join(folder, `${name}.html`), page);
const css = join(to, 'site.css');
writeFileSync(css, readFileSync(css, 'utf8').replaceAll('url(/fonts/', 'url(fonts/'));
for (const file of ['index.html', '404.html', '_headers', 'robots.txt']) rmSync(join(to, file), { force: true });
console.log(`Wrote ${name}.html and ${name}/ in ${folder}`);
