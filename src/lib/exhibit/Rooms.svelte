<script lang="ts">
	import { typeset } from '#lib/shared/markdown.ts';
	import { translator } from '#lib/i18n/context.ts';

	const t = translator();

	let { rooms }: { rooms: { anchor: string; title: string }[] } = $props();
</script>

{#if rooms.length > 1}
	<nav class="sw-rooms" aria-label={t('Parts of this exhibit')}>
		<ol>
			{#each rooms as room (room.anchor)}<li><a lang={t.own(room.title)} href="#{room.anchor}">{typeset(room.title)}</a></li>{/each}
		</ol>
	</nav>
{/if}
