import { getContext, setContext } from 'svelte';
import { english, type Translate } from './say.ts';

const KEY = Symbol('the language of the page');
const DONE = Symbol('words of the archive that are in it already');

/** The root layout says once what language the page is in, and which of the archive's own words have been translated. */
export function speak(get: () => Translate, translated: () => ReadonlySet<string>) {
	setContext(KEY, get);
	setContext(DONE, translated);
}

/**
 * The language of the page, for a component: const t = translator().
 * Where nobody has said, as in an exhibit on another website, it is English.
 */
export function translator(): Translate {
	const get = getContext<(() => Translate) | undefined>(KEY) ?? (() => english);
	const done = getContext<(() => ReadonlySet<string>) | undefined>(DONE);
	const t = ((words, values) => get()(words, values)) as Translate;
	t.n = (...args) => get().n(...args);
	t.pieces = (...args) => get().pieces(...args);
	t.list = (things) => get().list(things);
	t.own = (words, language) => (words && done?.().has(words) ? undefined : get().own(words, language));
	t.number = (...args) => get().number(...args);
	Object.defineProperties(t, { lang: { get: () => get().lang }, unread: { get: () => get().unread } });
	return t;
}
