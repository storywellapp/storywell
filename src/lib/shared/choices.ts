import { phrase } from '../i18n/say.ts';

/**
 * What people are asked before their work or their words are kept. The page shows
 * these, in the visitor's language with the English beside it, and the record of
 * the answer keeps the English that is written here.
 */
export const DEPOSIT_CHOICES = {
	show_public: phrase('Show it to the public'),
	allow_download: phrase('Let people download it'),
	allow_search: phrase('Let people search the words in it'),
	allow_ai: phrase('Let an AI service work on it')
} as const;
export const DEPOSIT_AGREED = phrase('I have read this and I agree.');

export const NARRATOR_LISTEN = {
	public: phrase('<strong>Anyone</strong>, once the stewards publish it.'),
	stewards: phrase('<strong>Only the stewards</strong> who look after the collection.')
} as const;
export const NARRATOR_SEARCH = phrase('Let people find it by searching for words I said');
export const NARRATOR_MACHINE = {
	question: phrase('May a computer program write down a first draft of what you said?'),
	yes: phrase('<strong>Yes</strong>, that is all right with me.'),
	no: phrase('<strong>No.</strong> A person writes it down from the start. If there is a draft that nobody has checked, it is deleted.')
} as const;

const plain = (sentence: string) => sentence.replace(/<\/?\w+>/g, '');

/** An answer as the history keeps it: the language of the page, and in English what each choice said. */
export const answered = (shownIn: string, choices: [string, boolean][]) => ({
	shown_in: shownIn,
	answers: choices.map(([sentence, yes]) => `${yes ? 'Yes' : 'No'}: ${plain(sentence)}`)
});
