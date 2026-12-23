<script lang="ts">
	/** Keeps a picture or recording covered until the visitor chooses to see it. Works without JavaScript. */
	import type { Snippet } from 'svelte';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { note, what, children }: { note: string; what: 'picture' | 'recording' | 'film'; children: Snippet } = $props();
</script>

{#if note}
	<details class="sw-noted">
		<summary class="sw-note">
			<span class="sw-note-words">{note}</span>
			<span class="sw-note-show">{t('Show the {what}', { what })}</span>
			<span class="sw-note-hide">{t('Cover the {what} again', { what })}</span>
		</summary>
		{@render children()}
	</details>
{:else}
	{@render children()}
{/if}
