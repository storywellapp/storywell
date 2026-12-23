/** A picture that has been read and made small enough to hand around: solid, and in the colors of the web. */
export interface Small {
	/** The size of the original as it is seen. */
	width: number;
	height: number;
	/** This copy: four bytes to a dot, `across` dots to a row. */
	pixels: Uint8ClampedArray<ArrayBuffer>;
	across: number;
	down: number;
}

/**
 * Takes a picture row by row and keeps only a smaller one, so that a very large
 * scan never has to be in memory whole. Each new dot is the average of the part
 * of the original it covers, which keeps thin letters readable.
 */
export class Smaller {
	readonly small: Small;
	/** For each dot of a row: the new dot it goes to, and how much of it. The rest goes to the next one. */
	private to: Uint32Array;
	private share: Float32Array;
	private line: Float32Array;
	private sums: Float32Array;
	private next: Float32Array;
	private y = 0;

	constructor(width: number, height: number, longSide: number) {
		const scale = Math.min(1, longSide / Math.max(width, height));
		const across = Math.max(1, Math.round(width * scale));
		const down = Math.max(1, Math.round(height * scale));
		// White, so that the missing end of a damaged page looks like paper.
		this.small = { width, height, across, down, pixels: new Uint8ClampedArray(across * down * 4).fill(255) };
		this.to = new Uint32Array(width);
		this.share = new Float32Array(width);
		for (let x = 0; x < width; x++) [this.to[x], this.share[x]] = place(x, across / width);
		this.line = new Float32Array(across * 3 + 3);
		this.sums = new Float32Array(across * 3);
		this.next = new Float32Array(across * 3);
	}

	/** Rows come from the top down, three bytes to a dot. */
	add(row: Uint8Array | Uint8ClampedArray) {
		const { width, height, across, down, pixels } = this.small;
		const { to, share, line } = this;
		line.fill(0);
		for (let x = 0, from = 0; x < width; x++, from += 3) {
			const at = to[x] * 3;
			const part = share[x];
			line[at] += row[from] * part;
			line[at + 1] += row[from + 1] * part;
			line[at + 2] += row[from + 2] * part;
			if (part < 1) {
				line[at + 3] += row[from] * (1 - part);
				line[at + 4] += row[from + 1] * (1 - part);
				line[at + 5] += row[from + 2] * (1 - part);
			}
		}
		const [out, part] = place(this.y++, down / height);
		for (let i = 0; i < across * 3; i++) {
			this.sums[i] += line[i] * part;
			this.next[i] += line[i] * (1 - part);
		}
		if (this.y < height && place(this.y, down / height)[0] === out) return;
		const covers = (across / width) * (down / height);
		for (let i = 0, at = out * across * 4; i < across * 3; i += 3, at += 4) {
			pixels[at] = this.sums[i] * covers;
			pixels[at + 1] = this.sums[i + 1] * covers;
			pixels[at + 2] = this.sums[i + 2] * covers;
		}
		[this.sums, this.next] = [this.next, this.sums.fill(0)];
	}
}

/** Where a row or a column goes when `scale` new ones stand for each, and how much of it goes there. */
function place(index: number, scale: number): [to: number, share: number] {
	// A hair more, so that a whole number does not come out just below itself.
	const start = index * scale + 1e-7;
	const to = Math.floor(start);
	return [to, Math.min(1, (to + 1 - start) / scale + 1e-6)];
}

/** Turns a picture the way its file says it was held, in the eight ways that TIFF and EXIF count. */
export function turned(small: Small, way: number): Small {
	if (!(way >= 2 && way <= 8)) return small;
	const { across, down, pixels } = small;
	const onItsSide = way >= 5;
	const wide = onItsSide ? down : across;
	const tall = onItsSide ? across : down;
	const from = new Uint32Array(pixels.buffer);
	const out = new Uint32Array(from.length);
	const mirrored = [2, 3, 7, 8].includes(way);
	const upended = [3, 4, 6, 7].includes(way);
	for (let y = 0; y < tall; y++) {
		for (let x = 0; x < wide; x++) {
			const u = onItsSide ? y : x;
			const v = onItsSide ? x : y;
			out[y * wide + x] = from[(upended ? down - 1 - v : v) * across + (mirrored ? across - 1 - u : u)];
		}
	}
	return {
		width: onItsSide ? small.height : small.width,
		height: onItsSide ? small.width : small.height,
		pixels: new Uint8ClampedArray(out.buffer),
		across: wide,
		down: tall
	};
}
