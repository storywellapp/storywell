import type { Piece } from '../shared/bring/gather.ts';

/**
 * Pictures chosen together with a list wait here while the rows are saved, and
 * the import's own page picks them up. They are only in this tab's memory. If
 * it closes, that page asks for the folder again.
 */
export interface Carried {
	importId: string;
	pieces: Piece[];
	/** Which item each picture goes to, when a person has already settled it. */
	settled?: Map<Piece, string>;
}

let held: Carried | null = null;

export const carry = (carried: Carried) => void (held = carried);

export function takeCarried(importId: string): Carried | null {
	const found = held?.importId === importId ? held : null;
	held = null;
	return found;
}
