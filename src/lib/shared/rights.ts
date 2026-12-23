import { rightsUri } from './vocab.ts';

/**
 * What each RightsStatements.org statement and Creative Commons license lets a
 * reader do, in plain words. Written from the published text, which is always linked
 * beside it and is what counts.
 */
const USE: Record<string, string> = {
	CNE: 'The archive has not looked into who holds the rights to this. You may look at it and link to it. Before you copy or publish it, find out whether you need permission.',
	UND: 'The archive looked into who holds the rights to this and could not settle it. You may look at it and link to it. Before you copy or publish it, ask the archive what it found.',
	NKC: 'The archive believes that nobody holds copyright in this, but could not be certain. You may use it wherever the law allows. Ask the archive first if you plan to publish it.',
	InC: 'This is protected by copyright. You may look at it, link to it, and use it in the ways the law allows without asking. For anything else, ask the rights holder first.',
	'InC-EDU': 'This is protected by copyright. You may use it for teaching and learning without asking. For anything else, ask the rights holder first.',
	'InC-NC': 'This is protected by copyright. You may use it without asking when the use is not commercial. For anything else, ask the rights holder first.',
	'InC-RUU': 'This is protected by copyright, and the rights holder is not known or cannot be found. You may use it wherever the law allows. If you know who the rights holder is, please tell the archive.',
	'InC-OW-EU': 'This is protected by copyright, and no rights holder was found after the search that European Union law asks for. You may use it in the ways the law allows. If you know who the rights holder is, please tell the archive.',
	'NoC-US': 'The archive believes this is free of copyright in the United States, so you may copy, share and publish it there. The rules in other countries may differ.',
	'NoC-NC': 'This is free of copyright. You may copy, share and change it without asking when the use is not commercial. An agreement limits commercial use, so ask the archive about that.',
	'NoC-CR': 'Copyright does not limit this, but an agreement made when it came to the archive does. Ask the archive what is allowed before you use it.',
	'NoC-OKLR': 'Copyright does not limit this, but another law does in at least one place. Ask the archive what is allowed before you use it.',
	'CC-BY': 'You may copy, share and change this for any purpose without asking. Give credit, link to the license, and say if you changed anything.',
	'CC-BY-SA': 'You may copy, share and change this for any purpose without asking. Give credit, link to the license, say if you changed anything, and share your version under the same license.',
	'CC-BY-NC': 'You may copy, share and change this without asking when the use is not commercial. Give credit, link to the license, and say if you changed anything.',
	'CC-BY-NC-SA': 'You may copy, share and change this without asking when the use is not commercial. Give credit, link to the license, say if you changed anything, and share your version under the same license.',
	'CC-BY-ND': 'You may copy and share this for any purpose without asking, as long as it is unchanged. Give credit and link to the license.',
	'CC-BY-NC-ND': 'You may copy and share this without asking when the use is not commercial and it is unchanged. Give credit and link to the license.',
	CC0: 'The rights holder has given up every right to this that the law lets them give up. You may use it for anything without asking.'
};

export const rightsUse = (code: string): string => USE[code] ?? USE.CNE;

/** The page a person reads. The http form in rightsUri is the one machines compare. */
export const rightsPage = (code: string): string => rightsUri(code).replace('http://', 'https://');
