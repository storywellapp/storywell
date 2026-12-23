<script lang="ts">
	/** From a page in the Desk to the translations of what is on it. Shown once visitors are offered a second language. */
	import { page } from '$app/state';
	import type { Translated } from '#lib/shared/translation.ts';

	let { kind, id }: { kind: Translated; id: string } = $props();
</script>

{#if page.data.site.languages.offered.length > 1}<a class="btn quiet" href="/desk/translations/{kind}/{id}">Other languages</a>{/if}
