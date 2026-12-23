import { phrase, type Values } from '../i18n/say.ts';

/**
 * An invitation is kept with its sentence in English, made when a steward sent it.
 * These are the sentences the Desk makes, so that the page can show them in the
 * language of the person who was invited.
 */
const SENTENCES = [
	phrase('You are invited to be a steward of {name}.'),
	phrase('You are invited to be a contributor of {name}.'),
	phrase('You are invited to the {circle} circle of {name}.')
];

const plain = (words: string) => words.replace(/[.*+?^$()|[\]\\]/g, '\\$&');

/** The sentence and what stands in its blanks, or null when somebody wrote the label themselves. */
export function invited(label: string): { sentence: string; values: Values } | null {
	for (const sentence of SENTENCES) {
		const found = label.match(new RegExp(`^${plain(sentence).replace(/\{(\w+)\}/g, '(?<$1>.+)')}$`));
		if (found) return { sentence, values: { ...found.groups } };
	}
	return null;
}
