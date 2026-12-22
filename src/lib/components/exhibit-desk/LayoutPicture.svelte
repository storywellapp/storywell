<script lang="ts" module>
	/** Pictures are solid, words are lines, a heading is a heavier line. Units are out of 60 by 40. */
	type Shape = ['picture' | 'words' | 'heading' | 'rule', number, number, number, number?];
	const lines = (x: number, y: number, w: number, n: number, gap = 4): Shape[] =>
		Array.from({ length: n }, (_, i) => ['words', x, y + i * gap, i === n - 1 ? w * 0.6 : w]);

	const SHAPES: Record<string, Shape[]> = {
		'section/plain': [['heading', 8, 13, 30], ...lines(8, 21, 38, 3)],
		'section/cover': [['picture', 0, 0, 60, 24], ['heading', 8, 29, 30], ...lines(8, 35, 38, 1)],
		'text/column': lines(17, 8, 26, 7),
		'text/large': [['heading', 8, 11, 44], ['heading', 8, 18, 44], ['heading', 8, 25, 26]],
		'quote/column': [['rule', 16, 9, 0.8, 18], ...lines(20, 11, 24, 3, 5), ['words', 20, 31, 12]],
		'quote/large': [['heading', 6, 11, 48], ['heading', 6, 18, 48], ['heading', 6, 25, 30], ['words', 6, 33, 14]],
		'item/wide': [['picture', 10, 4, 40, 27], ['words', 10, 35, 22]],
		'item/full': [['picture', 0, 0, 60, 31], ['words', 5, 35, 22]],
		'item/beside-left': [['picture', 4, 6, 28, 28], ...lines(37, 11, 19, 5)],
		'item/beside-right': [['picture', 28, 6, 28, 28], ...lines(4, 11, 19, 5)],
		'gallery/wall': [['picture', 4, 6, 15, 11], ['picture', 22, 6, 11, 16], ['picture', 36, 6, 20, 13], ['picture', 4, 22, 11, 14], ['picture', 18, 26, 16, 10], ['picture', 37, 23, 19, 13]],
		'gallery/grid': [0, 1].flatMap((row) => [0, 1, 2].map((column) => ['picture', 4 + column * 18, 4 + row * 17, 16, 15] as Shape)),
		'gallery/strip': [['picture', 4, 9, 17, 20], ['picture', 24, 9, 13, 20], ['picture', 40, 9, 20, 20], ['words', 4, 33, 12]]
	};
</script>

<script lang="ts">
	let { shape }: { shape: string } = $props();
	const shapes = $derived(SHAPES[shape] ?? []);
</script>

<svg viewBox="0 0 60 40" aria-hidden="true">
	{#each shapes as [kind, x, y, w, h], index (index)}
		<rect class={kind} {x} {y} width={w} height={h ?? (kind === 'heading' ? 3 : 1.2)} />
	{/each}
</svg>

<style>
	svg {
		width: 100%;
		background: var(--ground);
		border: 1px solid var(--rule);
	}
	.picture {
		fill: var(--rule-2);
	}
	.words {
		fill: var(--ink-3);
	}
	.heading {
		fill: var(--ink-2);
	}
	.rule {
		fill: var(--accent-text);
	}
</style>
