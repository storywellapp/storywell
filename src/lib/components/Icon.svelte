<script lang="ts" module>
	/** Line drawings for buttons. They are always beside words, or on a button that has a name. */
	const PATHS = {
		search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM20 20l-4-4',
		menu: 'M4 7h16M4 12h16M4 17h16',
		close: 'M6 6l12 12M18 6 6 18',
		right: 'M9 5l7 7-7 7',
		left: 'M15 5l-7 7 7 7',
		down: 'M5 9l7 7 7-7',
		up: 'M5 15l7-7 7 7',
		arrow: 'M4 12h16M14 6l6 6-6 6',
		play: 'M7 4.5v15l12-7.5z',
		pause: 'M8 5v14M16 5v14',
		back: 'M11 5 7 8.5 11 12M7 8.5h6a6 6 0 1 1-5.6 8.2',
		ahead: 'M13 5l4 3.5-4 3.5M17 8.5h-6a6 6 0 1 0 5.6 8.2',
		wall: 'M4 5h9v7H4zM16 5h4v7h-4zM4 15h5v5H4zM12 15h8v5h-8z',
		list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
		time: 'M4 12h16M7 9v6M12 7v10M17 9v6',
		map: 'M9 4 4 6v14l5-2 6 2 5-2V4l-5 2zM9 4v14M15 6v14',
		aim: 'M12 18.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22',
		pin: 'M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21ZM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
		walk: 'M13 4.5a1.5 1.5 0 1 0 0-.01M9 21l2-6 3 2.5V21M11 15l1-6-3.5 1.5V14M12 9l3 3h3',
		sound: 'M4 10v4M8 7v10M12 4v16M16 8v8M20 10.5v3',
		voice: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21',
		picture: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9.5h.01',
		paper: 'M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7',
		film: 'M3 6h18v12H3zM10 9.5v5l4.5-2.5z',
		thing: 'M9 3h6M10 3v4c0 1.5-4 3-4 8a6 6 0 0 0 12 0c0-5-4-6.5-4-8V3M6.5 12.5h11',
		person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20.5c.8-4 3.7-6 7.5-6s6.7 2 7.5 6',
		book: 'M12 6c-2-1.5-5-2-8-1.5v14c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-14c-3-.5-6 0-8 1.5ZM12 6v14',
		share: 'M12 15V4M8 7.5 12 4l4 3.5M6 12H5v8h14v-8h-1',
		download: 'M12 4v11M8 11.5l4 3.5 4-3.5M5 20h14',
		link: 'M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1',
		full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
		plus: 'M12 5v14M5 12h14',
		minus: 'M5 12h14',
		turn: 'M19 8a8 8 0 1 0 1 6M20 3v5h-5',
		filter: 'M4 7h16M7 12h10M10 17h4',
		check: 'M5 12.5l4.5 4.5L19 7.5',
		around: 'M12 8c-5 0-9 1.8-9 4s4 4 9 4 9-1.8 9-4M12 3c-2.2 0-4 4-4 9s1.8 9 4 9 4-4 4-9',
		cube: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
		palette: 'M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2.2-.6-1.5.3-2.8 2-2.8H18a3 3 0 0 0 3-3c0-5.5-4-10-9-10ZM7.5 11h.01M10.5 7.5h.01M15 8h.01',
		globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM3 12h18M12 3c-3 3-3.5 6-3.5 9s.5 6 3.5 9c3-3 3.5-6 3.5-9S15 6 12 3Z',
		inbox: 'M4 13l2.5-8h11L20 13v6H4zM4 13h5a3 3 0 0 0 6 0h5',
		people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 19.5c.6-3.5 3.2-5.5 6.5-5.5s5.9 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 6.2M18 14.5c2 .8 3.2 2.5 3.5 5',
		lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3M12 15v2',
		gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8',
		help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 17h.01',
		scan: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M4 12h16',
		scales: 'M12 4v16M8 20h8M5 7h14M5 7l-2.5 6h5zM19 7l-2.5 6h5z',
		bring: 'M4 14v6h16v-6M12 3v12M7.5 10.5 12 15l4.5-4.5',
		hand: 'M8 12V6a1.5 1.5 0 0 1 3 0v5M11 10V4.5a1.5 1.5 0 0 1 3 0V11M14 10.5V6a1.5 1.5 0 0 1 3 0v8a7 7 0 0 1-7 7c-3 0-4.5-1.5-6-4.5L2.8 13A1.5 1.5 0 0 1 5.4 11.5L8 15'
	} as const;
	export type IconName = keyof typeof PATHS;
</script>

<script lang="ts">
	let { name, size = 20, solid = false }: { name: IconName; size?: number; solid?: boolean } = $props();
</script>

<svg viewBox="0 0 24 24" width={size} height={size} class={{ solid: solid || name === 'play' }} aria-hidden="true"><path d={PATHS[name]} /></svg>

<style>
	svg {
		flex: none;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.9;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.solid {
		fill: currentColor;
	}
</style>
