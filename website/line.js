// Two small things. The words on the coil move toward the well as you scroll,
// and the wave plays the recording it was drawn from. Without this file the
// page reads the same, and the recording has ordinary controls.
const words = document.getElementById('words');
if (words && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
	const far = 1500;
	let waiting = false;
	const move = () => {
		waiting = false;
		if (scrollY < innerHeight * 1.2) words.setAttribute('startOffset', String(14 - Math.min(far, scrollY * 0.9)));
	};
	addEventListener('scroll', () => {
		if (!waiting) requestAnimationFrame(move);
		waiting = true;
	}, { passive: true });
	move();
}

const song = document.getElementById('song');
const play = document.getElementById('play');
const bars = [...document.querySelectorAll('#wave rect')];
if (song && play) {
	song.controls = false;
	play.hidden = false;
	const figure = play.parentElement;
	play.addEventListener('click', () => (song.paused ? song.play() : song.pause()));
	const show = () => {
		figure.classList.toggle('playing', !song.paused);
		play.setAttribute('aria-label', song.paused ? 'Play the recording' : 'Pause the recording');
	};
	for (const name of ['play', 'pause', 'ended']) song.addEventListener(name, show);
	song.addEventListener('timeupdate', () => {
		const at = song.duration ? (song.currentTime / song.duration) * bars.length : 0;
		bars.forEach((bar, i) => bar.classList.toggle('heard', i < at));
	});
}
