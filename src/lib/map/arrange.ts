/**
 * Where pins and names go. Pins that would lie on top of each other become one
 * pin that stands for all of them, and a name is written only where it fits.
 */
export interface Pin {
	id: string;
	name: string;
	/** Pixels, at the zoom the map has now. */
	x: number;
	y: number;
	n?: number;
}

export interface Group {
	key: string;
	ids: string[];
	x: number;
	y: number;
	/** What is written on it: a number, a run of numbers, or how many there are. */
	text: string;
	/** Which side the name goes on, or null when there is no room. */
	side: 'right' | 'left' | null;
}

/** 3, 4 and 5 become "3–5". 2 and 7 become "2, 7". More than that is a count. */
export function groupText(numbers: (number | undefined)[]): string {
	const known = numbers.filter((n): n is number => n !== undefined).sort((a, b) => a - b);
	if (known.length !== numbers.length || !known.length) return String(numbers.length);
	if (known.length === 1) return String(known[0]);
	if (known.every((n, i) => !i || n === known[i - 1] + 1)) return known.length === 2 ? known.join(', ') : `${known[0]}–${known.at(-1)}`;
	return known.length < 3 ? known.join(', ') : String(numbers.length);
}

/**
 * Puts pins closer than `reach` pixels together. The current one always stands
 * alone. When `open` is set there is no closer look to be had, so pins on one
 * spot are laid out in a ring instead.
 */
export function arrange(pins: Pin[], { current = null, reach = 32, open = false, names = true }: { current?: string | null; reach?: number; open?: boolean; names?: boolean } = {}): Group[] {
	const piles: Pin[][] = [];
	for (const pin of pins) {
		const pile = pin.id === current ? undefined : piles.find(([first]) => first.id !== current && Math.hypot(first.x - pin.x, first.y - pin.y) < reach);
		if (pile) pile.push(pin);
		else piles.push([pin]);
	}
	const groups = piles.flatMap((pile): Group[] => {
		const x = pile.reduce((sum, pin) => sum + pin.x, 0) / pile.length;
		const y = pile.reduce((sum, pin) => sum + pin.y, 0) / pile.length;
		if (pile.length > 1 && open) {
			const wide = Math.max(reach * 0.75, (pile.length * (reach + 8)) / (2 * Math.PI));
			return pile.map((pin, i) => {
				const angle = (i / pile.length) * 2 * Math.PI - Math.PI / 2;
				return { key: pin.id, ids: [pin.id], x: x + Math.cos(angle) * wide, y: y + Math.sin(angle) * wide, text: pin.n === undefined ? '' : String(pin.n), side: null };
			});
		}
		return [{ key: pile.map((pin) => pin.id).join(' '), ids: pile.map((pin) => pin.id), x, y, text: pile.length > 1 ? groupText(pile.map((pin) => pin.n)) : pile[0].n === undefined ? '' : String(pile[0].n), side: null }];
	});

	const taken = groups.map(({ x, y }) => ({ left: x - 18, right: x + 18, top: y - 16, bottom: y + 16 }));
	const byId = new Map(pins.map((pin) => [pin.id, pin]));
	const mineFirst = groups.toSorted((a, b) => Number(b.ids[0] === current) - Number(a.ids[0] === current));
	for (const group of mineFirst) {
		const pin = byId.get(group.ids[0])!;
		if (group.ids.length > 1 || !pin.name || (pin.id !== current && (!names || pin.n !== undefined))) continue;
		const wide = Math.min(pin.name.length * 7.4 + 14, 240);
		for (const side of ['right', 'left'] as const) {
			const left = side === 'right' ? group.x + 18 : group.x - 18 - wide;
			const box = { left, right: left + wide, top: group.y - 14, bottom: group.y + 14 };
			if (taken.some((one) => one.left < box.right && box.left < one.right && one.top < box.bottom && box.top < one.bottom)) continue;
			taken.push(box);
			group.side = side;
			break;
		}
		if (pin.id === current) group.side ??= 'right';
	}
	return groups;
}
