import { basisChoice, type Basis } from './basis.ts';
import { freeToUse } from './vocab.ts';

/**
 * What a steward should know before answering somebody who wants to use a thing.
 * An archive can only give away what is its own to give.
 */
export function useAdvice(item: { rights: string; basis: Basis; rights_holder: string }, owner = ''): { title: string; words: string } | null {
	const holder = owner || item.rights_holder;
	if (freeToUse(item.rights)) return { title: 'They do not need to ask.', words: 'The rights statement on this item already lets anyone use it. Say yes, and tell them how you would like to be credited.' };
	if (item.basis === 'permission')
		return {
			title: `This belongs to ${holder || 'somebody else'}, and it is not yours to give.`,
			words: 'Its owner let this archive show it. That does not let you give permission to other people. Say no, and tell them whom to ask, once the owner agrees to be named.'
		};
	if (item.basis === 'exception' || item.basis === 'unknown')
		return {
			title: `The reason you wrote down is “${basisChoice(item.basis)!.title}”.`,
			words: 'It covers what you show here, and it does not let you give permission to other people. They have to decide for themselves whether the law allows their use.'
		};
	return null;
}
