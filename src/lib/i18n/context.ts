import { getContext, setContext } from 'svelte';
import { english, type Translate } from './say.ts';

const KEY = Symbol('the language of the page');

/** The root layout says once what language the page is in. */
export const speak = (get: () => Translate) => setContext(KEY, get);

/**
 * The language of the page, for a component: const t = translator().
 * Where nobody has said, as in an exhibit on another website, it is English.
 */
export function translator(): Translate {
	const get = getContext<(() => Translate) | undefined>(KEY) ?? (() => english);
	const t = ((words, values) => get()(words, values)) as Translate;
	t.n = (...args) => get().n(...args);
	t.pieces = (...args) => get().pieces(...args);
	t.list = (things) => get().list(things);
	t.own = (language) => get().own(language);
	t.number = (...args) => get().number(...args);
	Object.defineProperties(t, { lang: { get: () => get().lang }, unread: { get: () => get().unread } });
	return t;
}
