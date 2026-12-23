<script lang="ts">
	import { onDestroy, onMount, tick, untrack } from 'svelte';
	import { beforeNavigate, invalidateAll } from '$app/navigation';
	import { heardTo, joinLines, lineAt, lineId, speakers, splitLine, type EditLine } from '#lib/shared/lines.ts';
	import { formatDay } from '#lib/shared/dates.ts';
	import { formatTime } from '#lib/shared/transcript.ts';

	interface Loaded {
		id: string;
		start_ms: number;
		end_ms: number;
		speaker: string;
		body: string;
		restricted: number;
		locked?: boolean;
	}

	interface Props {
		file: {
			id: string;
			name: string;
			mime: string;
			text_source: string;
			text_checked_at: number | null;
			text_checked_ms: number | null;
			text_drafted_ms: number | null;
			duration_ms: number | null;
			checked_by: string | null;
			cues: Loaded[];
		};
		narrator: string;
		interviewer: string;
		steward: boolean;
		/** True when a change of words hides the interview until a second steward looks. */
		published: boolean;
		privateRanges: [number, number][];
	}

	let { file, narrator, interviewer, steward, published, privateRanges }: Props = $props();

	const api = $derived(`/desk/api/transcripts/${file.id}`);
	const src = $derived(`/file/${file.id}/${encodeURIComponent(file.name)}`);

	const open = (cue: Loaded): EditLine => ({ id: cue.id, start_ms: cue.start_ms, end_ms: cue.end_ms, speaker: cue.speaker, body: cue.body, restricted: cue.restricted === 1 || cue.locked === true });
	const first = untrack(() => file);
	let lines = $state<EditLine[]>(first.cues.map(open));
	let locked = $state(new Set(first.cues.filter((cue) => cue.locked).map((cue) => cue.id)));
	let source = $state(first.text_source);
	const isDraft = $derived(source === 'machine' && file.text_checked_at === null);
	let unlocked = $state(untrack(() => !published));

	let media = $state<HTMLMediaElement>();
	let list = $state<HTMLOListElement>();
	let time = $state(0);
	let duration = $state((first.duration_ms ?? 0) / 1000);
	let playing = $state(false);
	let rate = $state(1);
	let heard = $state(first.text_checked_ms ?? 0);
	let focused = $state<string | null>(null);
	let extraNames = $state<string[]>([]);
	let newName = $state('');
	let undo = $state<{ gone: string[]; put: EditLine[]; label: string } | null>(null);

	const current = $derived(lineAt(lines, time * 1000));
	const total = $derived(duration ? duration * 1000 : (lines.at(-1)?.end_ms ?? 0));
	const used = $derived(speakers(lines));
	const names = $derived([...new Set([narrator, interviewer, ...used.map((one) => one.name), ...extraNames].filter(Boolean))]);
	const privateCount = $derived(lines.filter((line) => line.restricted).length);
	const finished = $derived(total > 0 && heard >= Math.min(total, lines.at(-1)?.end_ms ?? total) - 1500);
	/** Private stretches with no line in them, so the checker knows words are missing there. */
	const holes = $derived(privateRanges.filter(([from, to]) => !lines.some((line) => line.start_ms < to && line.end_ms > from)));

	// ---------------------------------------------------------------- saving

	const saved = new Set(first.cues.map((cue) => cue.id));
	const dirty = new Set<string>();
	const removed = new Set<string>();
	let heardSaved = first.text_checked_ms ?? 0;
	let pending = $state(0);
	let saving = $state(false);
	let offline = $state(false);
	let stopped = $state('');
	let notice = $state('');
	let timer: ReturnType<typeof setTimeout> | undefined;
	let tries = 0;

	const count = () => (pending = dirty.size + removed.size);

	function mark(id: string) {
		dirty.add(id);
		removed.delete(id);
		count();
		schedule();
	}

	function schedule(wait = 1200) {
		if (stopped) return;
		clearTimeout(timer);
		timer = setTimeout(() => void save(), wait);
	}

	async function save(leaving = false): Promise<boolean> {
		if (stopped) return false;
		if (saving) {
			schedule(400);
			return false;
		}
		if (!dirty.size && !removed.size && heard <= heardSaved) return true;
		clearTimeout(timer);
		saving = true;
		// Small groups, so renaming someone across a long interview still goes through.
		const ids = [...dirty].slice(0, 40);
		const gone = [...removed].slice(0, 40);
		const byId = new Map(lines.map((line) => [line.id, line]));
		const sending = ids.flatMap((id) => {
			const line = byId.get(id);
			return line ? [{ ...$state.snapshot(line), added: !saved.has(id) }] : [];
		});
		ids.forEach((id) => dirty.delete(id));
		gone.forEach((id) => removed.delete(id));
		const reached = Math.round(heard);
		const again = () => {
			ids.forEach((id) => dirty.add(id));
			gone.forEach((id) => !dirty.has(id) && removed.add(id));
			count();
		};
		try {
			const response = await fetch(api, {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				keepalive: leaving,
				body: JSON.stringify({ source, lines: sending, removed: gone.filter((id) => saved.has(id)), checked_ms: reached })
			});
			if (!response.ok) {
				again();
				const message = ((await response.json().catch(() => null)) as { message?: string } | null)?.message;
				if (response.status < 500) {
					stopped = message ?? 'This could not be saved. Load the page again.';
					return false;
				}
				throw new Error(message);
			}
			const result = (await response.json()) as { source: string; locked: string[]; movedToReview: boolean; copyRemoved: boolean };
			sending.forEach((line) => saved.add(line.id));
			gone.forEach((id) => saved.delete(id));
			heardSaved = reached;
			source = result.source;
			locked = new Set(result.locked);
			for (const line of lines) if (locked.has(line.id) && !line.restricted) line.restricted = true;
			if (result.movedToReview) notice = 'This interview has gone back for review. Visitors cannot see it until a second steward approves it.';
			if (result.copyRemoved) notice = 'The public copy was removed, because it may hold the lines just made private. Visitors cannot hear the recording until there is a new one.';
			offline = false;
			tries = 0;
			return true;
		} catch {
			again();
			offline = true;
			tries++;
			return false;
		} finally {
			saving = false;
			count();
			if (!stopped && (pending || offline)) schedule(offline ? Math.min(30000, 2000 * 2 ** tries) : 50);
		}
	}

	async function saveAll(): Promise<boolean> {
		for (let i = 0; i < 200; i++) {
			if (saving) await new Promise((resolve) => setTimeout(resolve, 100));
			else if (!(await save())) return false;
			else if (!dirty.size && !removed.size) return true;
		}
		return false;
	}

	// ---------------------------------------------------------------- lines

	/** Takes lines out, puts lines in or changes them, and remembers how to undo it. */
	function change(gone: string[], put: EditLine[], label: string) {
		const before = new Map(lines.map((line) => [line.id, $state.snapshot(line) as EditLine]));
		// What the narrator kept private stays so for good, so open words are not mixed into it by accident.
		const mixes =
			put.some((line) => before.has(line.id) && !locked.has(line.id) && privateRanges.some(([from, to]) => line.start_ms < to && line.end_ms > from)) ||
			(put.some((line) => locked.has(line.id)) && gone.some((id) => before.has(id) && !locked.has(id)));
		if (mixes && !confirm('This puts an open line into a part the narrator kept private. It becomes private too, and only the narrator can open it again. Go on?')) return;
		undo = {
			label,
			gone: put.filter((line) => !before.has(line.id)).map((line) => line.id),
			put: [...gone, ...put.map((line) => line.id)].flatMap((id) => before.get(id) ?? [])
		};
		const next = new Map(before);
		for (const id of gone) {
			next.delete(id);
			dirty.delete(id);
			if (saved.has(id)) removed.add(id);
		}
		for (const line of put) next.set(line.id, line);
		lines = [...next.values()].sort((a, b) => a.start_ms - b.start_ms || a.end_ms - b.end_ms);
		put.forEach((line) => mark(line.id));
		count();
		schedule();
	}

	function takeBack() {
		if (!undo) return;
		const { gone, put } = undo;
		change(gone, put, '');
		undo = null;
	}

	const box = (id: string) => document.getElementById(`words-${id}`) as HTMLTextAreaElement | null;

	async function goTo(id: string | undefined, caret = 0) {
		if (!id) return;
		await tick();
		const field = box(id);
		field?.focus();
		field?.setSelectionRange(caret, caret);
	}

	const at = () => {
		// The box with the caret in it, or the last one that had it when a button is pressed.
		const id = document.activeElement?.closest<HTMLElement>('[data-line]')?.dataset.line ?? focused;
		const index = lines.findIndex((line) => line.id === id);
		return index >= 0 ? index : Math.max(0, current);
	};

	function split() {
		const index = at();
		const line = lines[index];
		if (!line || !unlocked) return;
		const caret = box(line.id)?.selectionStart ?? line.body.length;
		const parts = splitLine($state.snapshot(line), caret);
		if (parts) {
			change([], parts, 'Split');
			void goTo(parts[1].id);
		} else addAfter(index);
	}

	/** A new empty line after this one, beginning where the recording has got to. */
	function addAfter(index: number) {
		if (!unlocked) return;
		const line = lines[index] ? ($state.snapshot(lines[index]) as EditLine) : null;
		const ceiling = lines[index + 1]?.start_ms ?? Math.max(total, (line?.end_ms ?? 0) + 5000);
		const now = Math.round(time * 1000);
		const start = line ? (now > line.start_ms + 300 && now < ceiling ? now : Math.min(line.end_ms, ceiling - 1)) : now;
		const next: EditLine = { id: lineId(), start_ms: start, end_ms: Math.max(start + 1, Math.min(ceiling, start + 5000)), speaker: '', body: '', restricted: false };
		change([], line && line.end_ms > start ? [{ ...line, end_ms: Math.max(line.start_ms + 1, start) }, next] : [next], 'New line');
		void goTo(next.id);
	}

	function join() {
		const index = at();
		if (index < 1 || !unlocked) return;
		const above = $state.snapshot(lines[index - 1]) as EditLine;
		const below = $state.snapshot(lines[index]) as EditLine;
		const caret = above.body.trim().length + (above.body.trim() && below.body.trim() ? 1 : 0);
		change([below.id], [joinLines(above, below)], 'Joined');
		void goTo(above.id, caret);
	}

	function remove() {
		const index = at();
		const line = lines[index];
		if (!line || !unlocked) return;
		change([line.id], [], 'Line deleted');
		void goTo((lines[index] ?? lines[index - 1])?.id);
	}

	/** Moves the start of a line to what is being heard now, and the end of the one above with it. */
	function startHere() {
		const index = at();
		const line = lines[index] && ($state.snapshot(lines[index]) as EditLine);
		if (!line || !unlocked) return;
		const start = Math.round(time * 1000);
		const above = lines[index - 1] && ($state.snapshot(lines[index - 1]) as EditLine);
		if ((above && start <= above.start_ms) || (lines[index + 1] && start >= lines[index + 1].start_ms)) return;
		const put = [{ ...line, start_ms: start, end_ms: Math.max(line.end_ms, start + 1) }];
		if (above && (above.end_ms > start || above.end_ms === line.start_ms)) put.push({ ...above, end_ms: start });
		change([], put, 'Time moved');
	}

	/**
	 * Names a line. In the part nobody has checked yet, the name carries on down
	 * until the speaker changes, so a two-person interview takes one touch per turn.
	 */
	function setSpeaker(index: number, name: string) {
		const line = lines[index];
		if (!line || !unlocked || line.speaker === name) return;
		const was = line.speaker;
		const put = [{ ...($state.snapshot(line) as EditLine), speaker: name }];
		for (let i = index + 1; i < lines.length && lines[i].speaker === was && lines[i].start_ms >= heard; i++) put.push({ ...($state.snapshot(lines[i]) as EditLine), speaker: name });
		change([], put, put.length > 1 ? `${put.length} lines named` : 'Name changed');
	}

	function rename(from: string, to: string) {
		const name = to.replace(/\s+/g, ' ').trim().slice(0, 80);
		if (name === from || !unlocked) return;
		const put = lines.filter((line) => line.speaker === from).map((line) => ({ ...($state.snapshot(line) as EditLine), speaker: name }));
		if (put.length) change([], put, `${put.length} lines renamed`);
	}

	function togglePrivate(line: EditLine) {
		if (locked.has(line.id)) return;
		line.restricted = !line.restricted;
		mark(line.id);
		schedule(100);
	}

	// ---------------------------------------------------------------- listening

	function toggle() {
		if (!media) return;
		if (media.paused) media.play().catch(() => {});
		else media.pause();
	}

	function jump(seconds: number) {
		if (media) media.currentTime = Math.max(0, media.currentTime + seconds);
	}

	function playFrom(ms: number) {
		if (!media) return;
		media.currentTime = ms / 1000;
		time = ms / 1000;
		media.play().catch(() => {});
	}

	function moved() {
		if (!media) return;
		const now = media.currentTime;
		if (!media.paused && !media.seeking && now > time && now - time < 2) {
			const next = heardTo(heard, time * 1000, now * 1000, lines);
			if (next !== heard) {
				heard = next;
				if (heard - heardSaved > 10000 && !pending) schedule(0);
			}
		}
		time = now;
	}

	function checkedToHere(index: number) {
		const line = lines[index];
		if (!line) return;
		heard = Math.max(heard, line.end_ms);
		schedule(300);
		void goTo(lines[index + 1]?.id);
	}

	// Keep the spoken line in view, unless someone is typing in a different one.
	$effect(() => {
		const index = current;
		if (!list || index < 0 || !playing) return;
		const row = untrack(() => list!.querySelector<HTMLElement>(`[data-line="${lines[index]?.id}"]`));
		const active = document.activeElement?.closest<HTMLElement>('[data-line]');
		if (!row || (active && list.contains(active) && Math.abs([...list.children].indexOf(active) - [...list.children].indexOf(row)) > 1)) return;
		const top = row.offsetTop;
		if (top < list.scrollTop + 20 || top + row.offsetHeight > list.scrollTop + list.clientHeight - 60) {
			list.scrollTo({ top: Math.max(0, top - 80), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
		}
	});

	function keys(event: KeyboardEvent) {
		if (event.isComposing) return;
		const field = event.target instanceof HTMLTextAreaElement ? event.target : null;
		const plain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
		const act = (work: () => void) => (event.preventDefault(), work());
		if (event.key === 'Escape') return act(toggle);
		if (event.altKey && !event.ctrlKey && !event.metaKey) {
			if (event.code === 'KeyK') return act(toggle);
			if (event.code === 'KeyJ') return act(() => jump(-3));
			if (event.code === 'KeyL') return act(() => jump(3));
			if (event.code === 'KeyP') return act(() => lines[at()] && togglePrivate(lines[at()]));
			if (event.code === 'KeyT') return act(startHere);
			if (event.code === 'Enter') return act(() => checkedToHere(at()));
			const digit = event.code.match(/^Digit([1-9])$/);
			if (digit && names[Number(digit[1]) - 1]) return act(() => setSpeaker(at(), names[Number(digit[1]) - 1]));
		}
		if (!field || !plain) return;
		const [from, to] = [field.selectionStart, field.selectionEnd];
		if (event.key === 'Enter') return act(split);
		if (event.key === 'Backspace' && from === 0 && to === 0 && at() > 0) return act(join);
		if (event.key === 'ArrowUp' && from === 0 && to === 0 && at() > 0) return act(() => void goTo(lines[at() - 1]?.id, lines[at() - 1]?.body.length));
		if (event.key === 'ArrowDown' && from === field.value.length && from === to) return act(() => void goTo(lines[at() + 1]?.id));
	}

	/** Lets a box grow with its words where the browser cannot do that by itself. */
	function grow(field: HTMLTextAreaElement) {
		if (CSS.supports('field-sizing', 'content')) return;
		const fit = () => {
			field.style.height = 'auto';
			field.style.height = `${field.scrollHeight + 2}px`;
		};
		fit();
		field.addEventListener('input', fit);
	}

	// ---------------------------------------------------------------- finishing

	let finishing = $state('');

	async function finish(yes: boolean) {
		if (yes && !finished) {
			const ok = confirm(`You have listened as far as ${formatTime(heard)} of ${formatTime(total)}. Mark the whole transcript as checked anyway?`);
			if (!ok) return;
		}
		finishing = '';
		if (!(await saveAll())) {
			finishing = 'Your last changes are not saved yet, so this has to wait. Check your connection and try again.';
			return;
		}
		const response = await fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ step: yes ? 'check' : 'uncheck' }) }).catch(() => null);
		if (!response?.ok) {
			finishing = ((await response?.json().catch(() => null)) as { message?: string } | null)?.message ?? 'That could not be saved. Please try again.';
			return;
		}
		if (((await response.json()) as { movedToReview: boolean }).movedToReview) notice = 'This interview has gone back for review, because the words are new to visitors.';
		await invalidateAll();
	}

	function measured() {
		if (!media || !Number.isFinite(media.duration)) return;
		duration = media.duration;
		if (file.duration_ms === null) {
			void fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ step: 'length', duration_ms: Math.round(media.duration * 1000) }) }).catch(() => {});
		}
	}

	/** Lines from a draft that is still being written. They are already saved. */
	export function append(more: Loaded[]) {
		source = 'machine';
		more.forEach((cue) => saved.add(cue.id));
		lines = [...lines, ...more.filter((cue) => !lines.some((line) => line.id === cue.id)).map(open)].sort((a, b) => a.start_ms - b.start_ms);
	}

	onMount(() => {
		if (media && media.readyState >= 1) measured();
		const hidden = () => document.visibilityState === 'hidden' && void save(true);
		document.addEventListener('visibilitychange', hidden);
		return () => document.removeEventListener('visibilitychange', hidden);
	});
	beforeNavigate(({ cancel, willUnload }) => {
		if (!pending || stopped) return;
		if (willUnload) cancel();
		else if (offline && !confirm('Some changes are not saved yet. Leave anyway?')) cancel();
		else void save(true);
	});
	onDestroy(() => clearTimeout(timer));
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="editor" onkeydown={keys}>
	<div class="desk-player">
		{#if file.mime.startsWith('video/')}
			<!-- svelte-ignore a11y_media_has_caption -->
			<video bind:this={media} {src} controls playsinline preload="metadata" onloadedmetadata={measured} ontimeupdate={moved} onplay={() => (playing = true)} onpause={() => (playing = false)}></video>
		{:else}
			<audio bind:this={media} {src} controls preload="metadata" onloadedmetadata={measured} ontimeupdate={moved} onplay={() => (playing = true)} onpause={() => (playing = false)}></audio>
		{/if}
		{#if lines.length}
			<div class="controls" role="toolbar" aria-label="Checking the transcript">
				<button type="button" onclick={toggle}>{playing ? 'Pause' : 'Play'}</button>
				<button type="button" onclick={() => jump(-3)}>Back 3 seconds</button>
				<label class="speed"
					><span class="visually-hidden">Speed</span>
					<select bind:value={rate} onchange={() => media && (media.playbackRate = rate)}>
						{#each [0.5, 0.75, 1, 1.25, 1.5, 2] as speed (speed)}<option value={speed}>{speed}× speed</option>{/each}
					</select></label
				>
				{#if unlocked}
					<span class="line-tools">
						<button type="button" onmousedown={(event) => event.preventDefault()} onclick={split}>Split here</button>
						<button type="button" onmousedown={(event) => event.preventDefault()} onclick={join} disabled={lines.length < 2}>Join to line above</button>
						<button type="button" onmousedown={(event) => event.preventDefault()} onclick={remove}>Delete line</button>
						{#if undo?.label}<button type="button" onclick={takeBack}>Undo: {undo.label.toLowerCase()}</button>{/if}
					</span>
				{/if}
			</div>
		{/if}
	</div>

	{#if lines.length}
		<div class="progress">
			<p>
				{#if file.text_checked_at}
					Checked{file.checked_by ? ` by ${file.checked_by}` : ''} on {formatDay(file.text_checked_at)}.
				{:else if isDraft}
					<strong>Written by software and not checked yet.</strong> Only stewards and {narrator} can read it.
				{:else}
					Not marked as checked yet.
				{/if}
				{#if !file.text_checked_at}
					<span class="number" aria-live="off">Checked up to {formatTime(heard)} of {formatTime(total)}.</span>
					{#if heard > 0 && !finished}<button type="button" class="link-btn" onclick={() => playFrom(Math.max(0, heard - 1000))}>Carry on from there</button>{/if}
				{/if}
			</p>
			<p class="state" class:bad={offline || stopped !== ''} role="status">
				{#if stopped}{stopped}{:else if offline}Not saved yet. Your changes are kept on this page and will be sent again.{:else if saving || pending}Saving{:else if unlocked}Saved{/if}
			</p>
		</div>
		{#if notice}<p class="notice" role="status">{notice}</p>{/if}
		{#if !unlocked}
			<p class="notice">
				Visitors can read this transcript. If you change its words, the interview is hidden until a second steward approves it again. Making a line private takes effect at once.
				<button type="button" class="link-btn" onclick={() => (unlocked = true)}>Edit the words</button>
			</p>
		{/if}

		<ol class="cues" bind:this={list}>
			{#each lines as line, index (line.id)}
				<li data-line={line.id} class:private={line.restricted} class:now={index === current && time > 0} class:heard={line.end_ms <= heard}>
					<button type="button" class="time number" onclick={() => playFrom(line.start_ms)} aria-label="Play from {formatTime(line.start_ms)}">{formatTime(line.start_ms)}</button>
					<div class="words">
						<select class="who" aria-label="Who is speaking at {formatTime(line.start_ms)}" value={line.speaker} disabled={!unlocked} onfocus={() => (focused = line.id)} onchange={(event) => setSpeaker(index, event.currentTarget.value)}>
							<option value="">No name</option>
							{#each names as name (name)}<option value={name}>{name}</option>{/each}
						</select>
						<textarea
							id="words-{line.id}"
							rows="1"
							spellcheck="true"
							aria-label="Words at {formatTime(line.start_ms)}"
							placeholder={line.restricted ? 'Private. Not written down.' : 'Type what was said'}
							value={line.body}
							readonly={!unlocked}
							{@attach grow}
							onfocus={() => (focused = line.id)}
							oninput={(event) => {
								line.body = event.currentTarget.value;
								mark(line.id);
							}}></textarea>
					</div>
					<label class="private-box" title={locked.has(line.id) ? 'The narrator asked for this to be private' : undefined}>
						<input type="checkbox" checked={line.restricted} disabled={locked.has(line.id)} onchange={() => togglePrivate(line)} />
						<span>{locked.has(line.id) ? 'Narrator' : 'Private'}</span>
					</label>
				</li>
			{/each}
		</ol>
		<p class="muted small">
			{lines.length} lines, {privateCount} private. Private lines stay in the Desk.
			{#each holes as [from, to] (from)}{' '}{formatTime(from)} to {formatTime(to)} is private and was not written down.{/each}
		</p>

		<div class="extras">
			{#if unlocked}
				<details>
					<summary>Names</summary>
					<p class="muted small">Change a name here and it changes on every line. Naming a line also names the lines after it that you have not checked yet, until the speaker changes.</p>
					<ul class="names">
						{#each used as one (one.name)}
							<li>
								<label for="name-{file.id}-{one.name}">{one.name || 'No name'} <span class="muted">{one.lines} {one.lines === 1 ? 'line' : 'lines'}</span></label>
								<span class="row">
									<input id="name-{file.id}-{one.name}" type="text" list="names-{file.id}" value={one.name} onkeydown={(event) => event.key !== 'Escape' && !event.altKey && event.stopPropagation()} />
									<button type="button" class="btn quiet" onclick={(event) => rename(one.name, (event.currentTarget.previousElementSibling as HTMLInputElement).value)}>Change everywhere</button>
								</span>
							</li>
						{/each}
						<li>
							<label for="new-name-{file.id}">Someone else who speaks</label>
							<span class="row">
								<input id="new-name-{file.id}" type="text" bind:value={newName} />
								<button type="button" class="btn quiet" disabled={!newName.trim()} onclick={() => ((extraNames = [...extraNames, newName.trim().slice(0, 80)]), (newName = ''))}>Add to the list</button>
							</span>
						</li>
					</ul>
					<datalist id="names-{file.id}">{#each names as name (name)}<option value={name}></option>{/each}</datalist>
				</details>
				<details>
					<summary>Keys, so your hands can stay on the keyboard</summary>
					<dl class="keys">
						<dt><kbd>Esc</kbd></dt><dd>Play or pause</dd>
						<dt><kbd>Alt</kbd> <kbd>J</kbd></dt><dd>Back 3 seconds</dd>
						<dt><kbd>Alt</kbd> <kbd>L</kbd></dt><dd>Forward 3 seconds</dd>
						<dt><kbd>Enter</kbd></dt><dd>Split the line here, or start a new one at the end</dd>
						<dt><kbd>Backspace</kbd></dt><dd>At the start of a line, join it to the one above</dd>
						{#each names.slice(0, 4) as name, i (name)}<dt><kbd>Alt</kbd> <kbd>{i + 1}</kbd></dt><dd>{name} is speaking</dd>{/each}
						<dt><kbd>Alt</kbd> <kbd>P</kbd></dt><dd>Make the line private, or open it</dd>
						<dt><kbd>Alt</kbd> <kbd>T</kbd></dt><dd>Start the line at what you are hearing now</dd>
						<dt><kbd>Alt</kbd> <kbd>Enter</kbd></dt><dd>Checked up to here, go to the next line</dd>
					</dl>
					<p class="muted small">On a Mac, Alt is the Option key.</p>
				</details>
			{/if}
		</div>

		{#if steward}
			<div class="finish">
				{#if file.text_checked_at}
					<button type="button" class="link-btn" onclick={() => finish(false)}>It still needs checking</button>
				{:else}
					<button type="button" class="btn" onclick={() => finish(true)}>I have checked this transcript</button>
					<span class="muted small">{isDraft ? 'After this, visitors who may open the interview can read and search it.' : 'This is noted in the history, with how far you listened.'}</span>
				{/if}
				{#if finishing}<p class="notice" role="alert">{finishing}</p>{/if}
			</div>
		{/if}
	{:else if unlocked}
		<button type="button" class="btn quiet" onclick={() => addAfter(-1)}>Type it here</button>
	{/if}
</div>

<style>
	audio,
	video {
		width: 100%;
		max-width: 46rem;
	}
	video {
		background: #000;
		max-height: 18rem;
	}
	.controls {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem 1.25rem;
		margin-top: 0.25rem;
	}
	.controls button,
	.speed select {
		min-height: 44px;
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		font-size: 0.95rem;
		text-decoration: underline;
		text-decoration-color: var(--rule-2);
		text-underline-offset: 0.25em;
		cursor: pointer;
	}
	.controls button:first-child {
		min-width: 3.2rem;
		text-align: left;
		font-weight: 600;
	}
	.controls button:disabled {
		color: var(--ink-3);
		text-decoration: none;
		cursor: default;
	}
	.speed select {
		width: auto;
		text-decoration: none;
	}
	.line-tools {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1.25rem;
		padding-left: 1.25rem;
		border-left: 1px solid var(--rule);
	}
	.progress {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 0.25rem 1.5rem;
		margin-top: 0.5rem;
		font-size: 0.95rem;
	}
	.progress p {
		margin: 0;
	}
	.progress .number {
		font-size: 0.85rem;
	}
	.state {
		color: var(--ink-3);
	}
	.state.bad {
		color: var(--warn);
	}
	.cues {
		position: relative;
		height: min(66dvh, 44rem);
		overflow-y: auto;
		margin: 0.5rem 0;
		padding: 0;
		list-style: none;
		border-block: 1px solid var(--rule);
	}
	.cues li {
		display: grid;
		grid-template-columns: 3.9rem minmax(0, 1fr) auto;
		gap: 0 0.75rem;
		align-items: start;
		padding: 0.35rem 0.5rem 0.35rem 0;
		border-bottom: 1px solid var(--rule);
		border-left: 2px solid transparent;
		content-visibility: auto;
		contain-intrinsic-size: auto 5rem;
	}
	.cues li:last-child {
		border-bottom: 0;
	}
	.cues li.now {
		border-left-color: var(--accent-text);
	}
	.cues li.private {
		background: repeating-linear-gradient(135deg, transparent 0 6px, color-mix(in srgb, var(--ink-3) 7%, transparent) 6px 7px);
	}
	.time {
		min-width: 44px;
		min-height: 44px;
		padding: 0 0.3rem;
		border: 0;
		background: none;
		color: var(--ink-3);
		font-size: 0.8rem;
		text-align: right;
		cursor: pointer;
	}
	.time:hover {
		color: var(--accent-text);
	}
	.heard .time {
		color: var(--good);
	}
	.words {
		min-width: 0;
	}
	.who {
		width: auto;
		max-width: 100%;
		min-height: 44px;
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink-2);
		font-size: 0.86rem;
		font-weight: 600;
		cursor: pointer;
	}
	.who:disabled {
		opacity: 1;
		appearance: none;
		cursor: default;
	}
	.words textarea {
		display: block;
		width: 100%;
		min-height: 0;
		margin: -0.35rem 0 0.25rem;
		padding: 0.25rem 0.4rem;
		margin-left: -0.4rem;
		border: 1px solid transparent;
		border-radius: var(--r);
		background: none;
		color: var(--ink);
		font-family: var(--serif);
		font-size: 1.12rem;
		line-height: 1.5;
		resize: none;
		overflow: hidden;
		field-sizing: content;
	}
	.words textarea:hover:not([readonly]) {
		border-color: var(--rule);
	}
	.private-box {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		min-height: 44px;
		font-size: 0.85rem;
		color: var(--ink-3);
		cursor: pointer;
	}
	.extras details {
		margin-top: 0.5rem;
	}
	.extras summary {
		min-height: 44px;
		padding-block: 0.6rem;
		cursor: pointer;
	}
	.names {
		display: grid;
		gap: 0.75rem;
		max-width: 34rem;
		margin: 0.75rem 0;
		padding: 0;
		list-style: none;
	}
	.names .row {
		flex-wrap: nowrap;
		gap: 0.75rem;
		margin-top: 0.2rem;
	}
	.names .btn {
		flex: none;
	}
	.keys {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 0.35rem 1.25rem;
		margin: 0.5rem 0;
	}
	.keys dd {
		margin: 0;
	}
	kbd {
		font-family: var(--mono);
		font-size: 0.82rem;
	}
	.finish {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 1rem;
		margin-top: 1rem;
	}
	.finish .notice {
		flex-basis: 100%;
	}
	@media (max-width: 40rem) {
		.cues li {
			grid-template-columns: 3.4rem minmax(0, 1fr);
		}
		.private-box {
			grid-column: 2;
			margin-top: -0.4rem;
		}
		.line-tools {
			padding-left: 0;
			border-left: 0;
		}
		.names .row {
			flex-wrap: wrap;
		}
	}
</style>
