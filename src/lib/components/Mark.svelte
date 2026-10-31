<script lang="ts">
	let { size = 18 }: { size?: number } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2">
	<circle cx="16" cy="16" r="14" />
	<circle cx="16" cy="16" r="8.5" />
	<circle cx="16" cy="16" r="3" />
</svg>
