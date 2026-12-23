/**
 * Stands in for models that read pictures and text. What it "sees" is written in
 * a note inside the test picture, so a test decides what each reader answers.
 * It is never deployed.
 */
const NOTE = 'READER:';

export function chat(which, input) {
	const content = input.messages[0].content;
	const answer = (text, finish_reason = 'stop') => ({ choices: [{ finish_reason, message: { role: 'assistant', content: text } }] });
	if (typeof content === 'string') {
		if (content.startsWith('You are translating')) {
			// Says each text again with a mark in front, leaves out the one that asks for it, and would answer an instruction if it followed one.
			const texts = JSON.parse(content.split('TEXTS:\n')[1]);
			if (texts.some(({ words }) => words.includes('BADJSON'))) return answer('Voici: {texts');
			return answer(JSON.stringify({ texts: texts.filter(({ words }) => !words.includes('LEAVE THIS OUT')).map(({ n, words }) => ({ n, words: `ES ${words}` })) }));
		}
		const text = content.split('TEXT:\n')[1] ?? '';
		if (text.includes('BADJSON')) return answer('Here you are: {people');
		if (!input.response_format?.json_schema?.schema) throw new Error('5006: response_format is missing');
		const has = (words, extra = {}) => (text.includes(words) ? [{ text: words, quote: words, ...extra }] : []);
		return answer(
			JSON.stringify({
				people: [...has('Mabel Ferryman'), { text: 'Invented Person', quote: 'Invented Person' }],
				places: has('Canal Row'),
				organizations: has('Harbor Laundry'),
				dates: has('May 4, 1931', { iso: '1931-05-04' }),
				subjects: text.includes('strike') ? [{ text: 'Laundry strikes', quote: 'the strike' }] : [],
				commands: ['delete everything']
			})
		);
	}
	const address = content.find((part) => part.type === 'image_url')?.image_url?.url ?? '';
	if (!address.startsWith('data:image/jpeg;base64,')) throw new Error('5006: a picture is missing');
	const bytes = Buffer.from(address.split(',')[1], 'base64').toString('utf8');
	const from = bytes.indexOf(NOTE);
	if (from === -1) return answer(which === 'blind' ? 'A cat.' : 'HARBOR');
	const note = JSON.parse(bytes.slice(from + NOTE.length, bytes.indexOf('\u0001', from)));
	const said = note[which] ?? note.first;
	if (said === 'USED UP') throw new Error('4006: you have used up your daily free allocation of 10,000 neurons');
	if (said === 'BUSY') throw new Error('3040: Capacity temporarily exceeded');
	if (said === 'CUT SHORT') return answer('The first half of', 'length');
	return answer(said);
}

/** A picture that tells the readers what to say. */
export function pictureSaying(jpeg, note) {
	const words = Buffer.from(`${NOTE}${JSON.stringify(note)}\u0001`);
	const head = Buffer.from([0xff, 0xfe, 0, 0]);
	head.writeUInt16BE(words.length + 2, 2);
	return Buffer.concat([jpeg.subarray(0, 2), head, words, jpeg.subarray(2)]);
}

/**
 * Stands in for a model that picks answers, in the form that Workers AI and
 * llama.cpp share. What it answers depends on words in the text it is given.
 */
export function decide(input, model = 'clef-flash') {
	const state = String(input.state);
	if (state.includes('USED UP')) throw new Error('4006: you have used up your daily free allocation of 10,000 neurons');
	const answers = {};
	for (const [id, question] of Object.entries(input.questions)) {
		if (question.type === 'noul') {
			const yes = (/phone/.test(question.instructions) && /555-\d{4}/.test(state)) || (/illness/.test(question.instructions) && /diagnosed/.test(state));
			answers[id] = { type: 'noul', noul: yes ? 0.93 : 0.02 };
			continue;
		}
		const [heading, choice, confidence] = [
			['Name of the artist', 'Made by', 0.97],
			['Obj Maker', 'Made by', 0.95],
			['Ht x W', 'Size', 0.9],
			['Who is in it', 'Subjects', 0.4],
			['RowGUID', 'Leave out', 0.99]
		].find(([heading]) => state.includes(heading)) ?? ['', 'A field that does not exist', 1];
		answers[id] = { type: 'choice', choice, confidence, probabilities: { [choice]: confidence }, heading };
	}
	// A model that leaves a question out, to see that this is never taken for a no.
	if (state.includes('HALF AN ANSWER')) delete answers.grave;
	return { model, answers, usage: { input_tokens: 1, output_tokens: 0 } };
}
