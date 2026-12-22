<script lang="ts">
	import { typeset } from '#lib/shared/markdown.ts';

	let { rooms }: { rooms: { anchor: string; title: string }[] } = $props();
</script>

{#if rooms.length > 1}
	<nav class="sw-rooms" aria-label="Parts of this exhibit">
		<ol>
			{#each rooms as room (room.anchor)}<li><a href="#{room.anchor}">{typeset(room.title)}</a></li>{/each}
		</ol>
	</nav>
{/if}
