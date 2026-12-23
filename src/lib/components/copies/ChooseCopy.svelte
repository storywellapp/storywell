<script lang="ts">
	/** Choosing a copy: its folder, or the ZIP files it was saved as. */
	let { onchoose, disabled = false }: { onchoose: (files: File[]) => void; disabled?: boolean } = $props();
	let folder: HTMLInputElement;
	let zips: HTMLInputElement;

	function take(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const files = [...(input.files ?? [])];
		input.value = '';
		if (files.length) onchoose(files);
	}
</script>

<div class="row">
	<button type="button" class="btn quiet" {disabled} onclick={() => folder.click()}>Choose the folder</button>
	<button type="button" class="btn quiet" {disabled} onclick={() => zips.click()}>Choose ZIP files</button>
</div>
<input bind:this={folder} type="file" webkitdirectory hidden onchange={take} aria-label="The folder of the copy" />
<input bind:this={zips} type="file" accept=".zip,application/zip" multiple hidden onchange={take} aria-label="The ZIP files of the copy" />
