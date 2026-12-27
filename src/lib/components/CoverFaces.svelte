<script lang="ts">
	import { onDestroy } from 'svelte';
	import { drawCovered, type Cover } from '#lib/client/private.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	/** Solid boxes over faces, name tags and number plates. The picture is drawn again without what is under them. */
	let {
		file,
		done,
		cancel
	}: {
		file: Blob;
		done: (covered: { blob: Blob; width: number; height: number }) => void | Promise<void>;
		cancel: () => void;
	} = $props();

	interface Box extends Cover {
		key: number;
	}
	let boxes = $state<Box[]>([]);
	let chosen = $state<number | null>(null);
	let busy = $state(false);
	let problem = $state('');
	let stage = $state<HTMLElement>();
	let next = 0;
	// svelte-ignore state_referenced_locally
	const address = URL.createObjectURL(file);
	onDestroy(() => URL.revokeObjectURL(address));

	const LEAST = 0.02;
	const keep = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
	const pointIn = (event: PointerEvent) => {
		const area = stage!.getBoundingClientRect();
		return { x: keep((event.clientX - area.left) / area.width, 0, 1), y: keep((event.clientY - area.top) / area.height, 0, 1) };
	};

	let drag: { key: number; from: { x: number; y: number }; box: Cover | null } | null = null;

	function press(event: PointerEvent) {
		if (event.button !== 0) return;
		const at = pointIn(event);
		const target = (event.target as HTMLElement).closest<HTMLElement>('[data-box]');
		stage!.setPointerCapture(event.pointerId);
		if (target) {
			const key = Number(target.dataset.box);
			chosen = key;
			drag = { key, from: at, box: { ...boxes.find((box) => box.key === key)! } };
			return;
		}
		const key = next++;
		boxes.push({ key, x: at.x, y: at.y, w: 0, h: 0 });
		chosen = key;
		drag = { key, from: at, box: null };
	}

	function move(event: PointerEvent) {
		if (!drag) return;
		const at = pointIn(event);
		const box = boxes.find((one) => one.key === drag!.key)!;
		if (drag.box) {
			box.x = keep(drag.box.x + at.x - drag.from.x, 0, 1 - box.w);
			box.y = keep(drag.box.y + at.y - drag.from.y, 0, 1 - box.h);
		} else {
			box.x = Math.min(at.x, drag.from.x);
			box.y = Math.min(at.y, drag.from.y);
			box.w = Math.abs(at.x - drag.from.x);
			box.h = Math.abs(at.y - drag.from.y);
		}
	}

	function release() {
		if (drag && !drag.box) {
			const box = boxes.find((one) => one.key === drag!.key)!;
			// A tap makes a cover too, about as large as a face in a group.
			if (box.w < LEAST || box.h < LEAST) Object.assign(box, around(box.x, box.y));
		}
		drag = null;
	}

	function around(x: number, y: number): Cover {
		const area = stage!.getBoundingClientRect();
		const w = 0.09;
		const h = keep((w * 1.25 * area.width) / area.height, LEAST, 1);
		return { x: keep(x - w / 2, 0, 1 - w), y: keep(y - h / 2, 0, 1 - h), w, h };
	}

	function add() {
		const key = next++;
		boxes.push({ key, ...around(0.5, 0.5) });
		chosen = key;
		requestAnimationFrame(() => stage?.querySelector<HTMLElement>(`[data-box="${key}"]`)?.focus());
	}

	function remove(key: number | null) {
		boxes = boxes.filter((box) => box.key !== key);
		chosen = boxes.at(-1)?.key ?? null;
	}

	function press_key(event: KeyboardEvent, box: Box) {
		const step = 0.01;
		const [dx, dy] = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key] ?? [0, 0];
		if (event.key === 'Delete' || event.key === 'Backspace') remove(box.key);
		else if (!dx && !dy) return;
		else if (event.shiftKey) {
			box.w = keep(box.w + dx, LEAST, 1 - box.x);
			box.h = keep(box.h + dy, LEAST, 1 - box.y);
		} else {
			box.x = keep(box.x + dx, 0, 1 - box.w);
			box.y = keep(box.y + dy, 0, 1 - box.h);
		}
		event.preventDefault();
	}

	async function save() {
		busy = true;
		problem = '';
		try {
			const covered = await drawCovered(file, $state.snapshot(boxes));
			if (!covered) throw new Error(t('This browser cannot open this picture.'));
			await done(covered);
		} catch (error) {
			problem = (error as Error).message;
		}
		busy = false;
	}
</script>

<div class="cover">
	<p>{t('Draw a box over each face, name tag or number plate. A tap makes a small one. Drag a box to move it.')}</p>
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="stage" bind:this={stage} onpointerdown={press} onpointermove={move} onpointerup={release} onpointercancel={release}>
		<img src={address} alt="" draggable="false" />
		{#each boxes as box, index (box.key)}
			<button
				type="button"
				class="box"
				class:chosen={chosen === box.key}
				data-box={box.key}
				style="left: {box.x * 100}%; top: {box.y * 100}%; width: {box.w * 100}%; height: {box.h * 100}%"
				aria-label={t('Cover {n}. Arrow keys move it, and with Shift they change its size. Delete takes it away.', { n: index + 1 })}
				onfocus={() => (chosen = box.key)}
				onkeydown={(event) => press_key(event, box)}
			></button>
		{/each}
	</div>
	<div class="row">
		<button type="button" class="btn quiet" onclick={add}>{t('Add a cover')}</button>
		<button type="button" class="btn quiet" disabled={chosen === null} onclick={() => remove(chosen)}>{t('Take this one away')}</button>
	</div>
	<p class="muted">{t('What is under a cover is not in the new picture, so nobody can bring it back. Clothes, tattoos and places can still show who somebody is.')}</p>
	{#if problem}<p class="notice" role="alert">{problem}</p>{/if}
	<div class="row">
		<button type="button" class="btn" disabled={busy || !boxes.length} onclick={save}>{busy ? t('Saving') : t('Use this picture')}</button>
		<button type="button" class="btn quiet" disabled={busy} onclick={cancel}>{t('Cancel')}</button>
	</div>
</div>

<style>
	.cover {
		display: grid;
		gap: 0.9rem;
		justify-items: start;
	}
	.cover p {
		margin: 0;
	}
	.stage {
		position: relative;
		max-width: 100%;
		line-height: 0;
		cursor: crosshair;
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
	}
	img {
		display: block;
		max-width: 100%;
		max-height: min(70vh, 44rem);
		pointer-events: none;
	}
	.box {
		position: absolute;
		padding: 0;
		background: #000;
		border: 0;
		border-radius: 0;
		cursor: move;
		outline: 2px solid #fff;
		outline-offset: 0;
	}
	.box.chosen {
		outline: 3px solid var(--signal, #ffb000);
	}
</style>
