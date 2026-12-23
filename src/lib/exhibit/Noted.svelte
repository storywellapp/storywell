<script lang="ts">
	/** Keeps a picture or recording covered until the visitor chooses to see it. Works without JavaScript. */
	import type { Snippet } from 'svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { note, what, children }: { note: string; what: 'picture' | 'recording' | 'film'; children: Snippet } = $props();
	const SHOW = $derived({ picture: t('Show the picture'), recording: t('Show the recording'), film: t('Show the film') });
	const COVER = $derived({ picture: t('Cover the picture again'), recording: t('Cover the recording again'), film: t('Cover the film again') });
</script>

{#if note}
	<details class="sw-noted">
		<summary class="sw-note">
			<span class="sw-note-words">{note}</span>
			<span class="sw-note-show">{SHOW[what]}</span>
			<span class="sw-note-hide">{COVER[what]}</span>
		</summary>
		{@render children()}
	</details>
{:else}
	{@render children()}
{/if}
