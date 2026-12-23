<script lang="ts">
	import type { ShownExhibit } from '#lib/exhibit/types.ts';
	import '#lib/exhibit/exhibit.css';
	import { enhance } from '#lib/exhibit/enhance.js';
	import ExhibitView from '#lib/exhibit/ExhibitView.svelte';

	/** An exhibit on the archive's own pages: the shared view, its styles, and what it gains with JavaScript. */
	let { exhibit, filePath, roomPath }: { exhibit: ShownExhibit; filePath?: string; roomPath?: string } = $props();
	let holder: HTMLElement;

	$effect(() => {
		// Set up again if the page turns to a different exhibit.
		void exhibit;
		return enhance(holder);
	});
</script>

<div bind:this={holder}><ExhibitView {exhibit} {filePath} {roomPath} /></div>
