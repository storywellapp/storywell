<script lang="ts">
	import { page } from '$app/state';
</script>

<svelte:head><title>{page.status === 404 ? 'Not found' : 'Something went wrong'}</title></svelte:head>

<div class="page wrap">
	<p class="label">{page.status}</p>
	<h1>{page.status === 404 ? 'We could not find that.' : 'Something went wrong.'}</h1>
	<p class="lede">
		{#if page.status === 404}
			It may have moved, or you may need to sign in to see it.
		{:else}
			{page.error?.message}
		{/if}
	</p>
	<p><a href="/">Back to the archive</a></p>
</div>

<style>
	.wrap {
		padding-block: 5rem;
	}
	h1 {
		margin: 0.5rem 0 1rem;
	}
</style>
