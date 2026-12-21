/**
 * One exhibit with every kind of block in every layout, for tests and for
 * looking at while working on the design. The records are real and out of
 * copyright: photographs and drawings shown at the Paris Exposition in 1900,
 * now at the Library of Congress, and a recording from 1909. The pictures
 * themselves are not in this repository.
 */
import type { Entry, ExhibitItem, Look, ShownExhibit } from './types.ts';

type Facts = Partial<ExhibitItem> & { size?: [number, number]; alt?: string };

let next = 1;
function record(id: string, title: string, facts: Facts = {}): ExhibitItem {
	const { size = [1800, 1450], alt = title, ...rest } = facts;
	return {
		accession: `PX-${String(next++).padStart(4, '0')}`,
		title,
		kind: 'photograph',
		creator: '',
		date_text: '1899 or 1900',
		date_sort: 18990101,
		credit: 'Library of Congress, Prints and Photographs Division. No known restrictions.',
		content_note: '',
		image: { id, width: size[0], height: size[1], alt },
		media: null,
		...rest
	};
}

const ASKEW = 'Thomas E. Askew';
const drawing = (id: string, title: string, alt: string, size: [number, number], extra: Facts = {}) =>
	record(id, title, { kind: 'record', creator: 'W. E. B. Du Bois and students of Atlanta University', date_text: '1900', date_sort: 19000101, alt, size, ...extra });

const ensemble = record('summit-avenue-ensemble', 'Summit Avenue Ensemble, Atlanta', {
	creator: ASKEW,
	size: [1800, 1464],
	alt: 'Six young men in suits posed with violins, a guitar, a mandolin, a cello and a harp in a photographer’s studio'
});
const nine = record('nine-women-atlanta-university', 'Nine women on the steps of a building at Atlanta University', {
	creator: ASKEW,
	size: [1800, 1524],
	alt: 'Nine young women in dark dresses and white blouses seated on stone steps'
});
const four = record('four-women-atlanta-university', 'Four women seated on steps at Atlanta University', {
	creator: ASKEW,
	size: [1800, 1265],
	alt: 'Four women in straw hats and long skirts sitting close together on wooden steps'
});
const students = record('group-on-steps-atlanta-university', 'Men and women on the steps at Atlanta University', { creator: ASKEW, size: [1800, 1458] });
const askew = record('askew-self-portrait', 'Self-portrait', { creator: ASKEW, size: [1223, 1800], alt: 'A man with a moustache and pointed beard, in a suit and soft bow tie, looking to the left' });
const daughter = record('askew-daughter', 'The photographer’s daughter, with an open book', {
	creator: ASKEW,
	size: [1800, 1238],
	alt: 'A girl resting her cheek on her hand over an open illustrated book, beside a large potted plant'
});
const usher = record('bazoline-usher', 'Bazoline Estelle Usher, student at Atlanta University', { size: [1254, 1800], alt: 'Oval portrait of a girl in a checked dress with a wide white ruffled collar' });
const proctor = record('reverend-proctor', 'Reverend Henry Hugh Proctor, pastor of First Congregational Church', { creator: ASKEW, size: [1231, 1800] });
const church = record('first-congregational-church', 'Members of First Congregational Church, Atlanta', { creator: ASKEW, size: [1800, 1423] });
const baseball = record('morris-brown-baseball', 'Baseball players from Morris Brown College', { size: [1800, 1443] });
const drugstore = record('mcdougald-drug-store', 'Inside Dr. McDougald’s drug store', { size: [1800, 1399] });
const carriage = record('howard-family-carriage', 'David Tobias Howard, his mother Fannie Howard and his wife Ella Branner Howard', { size: [1800, 1407] });
const home = record('lawyers-home-atlanta', 'A lawyer’s home in Atlanta', { creator: ASKEW, size: [1800, 1486] });

const acres = drawing('chart-acres-of-land', 'Acres of land owned by Negroes in Georgia', 'Hand-colored bar chart in red ink. The bars lengthen from 1874 to 1899.', [1427, 1800]);
const property = drawing('chart-taxable-property', 'Assessed valuation of all taxable property owned by Georgia Negroes', 'Hand-colored rings in black, blue, yellow and red, one for each year', [1437, 1800]);
const furniture = drawing('chart-household-furniture', 'Assessed value of household and kitchen furniture', 'Hand-colored spiral bars that wind inward, one for each year', [1419, 1800]);
const rural = drawing('chart-city-and-rural-population', 'City and rural population, 1890', 'A line that breaks twice and then winds into a red spiral', [1432, 1800]);
const occupations = drawing('chart-occupations', 'Occupations of Negroes and whites in Georgia', 'Two hand-colored fans, one above the other', [1426, 1800]);
const counties = drawing('chart-population-by-county', 'Negro population of Georgia by counties', 'Two maps of Georgia, 1870 and 1880, with each county colored by hand', [1434, 1800]);
const title = drawing('chart-the-georgia-negro', 'The Georgia Negro: a social study', 'Two halves of the globe, with lines joining Africa and the Americas', [1441, 1800], {
	content_note: 'This drawing shows the routes of the slave trade.'
});
const article = record('du-bois-article-1900-p576', 'The American Negro at Paris', {
	kind: 'article',
	creator: 'W. E. B. Du Bois',
	date_text: 'November 1900',
	date_sort: 19001101,
	credit: 'The American Monthly Review of Reviews, volume 22, pages 575 to 577.',
	alt: 'A page of a magazine with a photograph of the exhibit: frames, shelves and hinged panels covering two walls',
	size: [1305, 1800]
});
const letter = record('', 'A letter about the exhibit that has not been photographed yet', { kind: 'letter', image: null, credit: 'Listed here so that a record with no picture can be seen.' });

const LINES: [number, number, string][] = [
	[0.4, 12.6, 'Swing low, sweet chariot, coming for to carry me home.'],
	[13.1, 23.6, 'Swing low, sweet chariot, coming for to carry me home.'],
	[24.1, 35, 'Swing low, sweet chariot, coming for to carry me home.'],
	[35.5, 46.8, 'Swing low, sweet chariot, coming for to carry me home.'],
	[47.5, 60.2, 'I’m sometimes up, I’m sometimes down, coming for to carry me home.'],
	[60.9, 73, 'But still my soul feels heavenly bound, coming for to carry me home.'],
	[73.7, 84.8, 'Swing low, sweet chariot, coming for to carry me home.'],
	[85.4, 96.4, 'Swing low, sweet chariot, coming for to carry me home.'],
	[97, 109.2, 'I looked over Jordan and what did I see, coming for to carry me home.']
];
const START = 47;
const END = 109.5;
const song = record('', 'Swing Low, Sweet Chariot', {
	kind: 'audio',
	creator: 'Fisk University Jubilee Quartet',
	date_text: '1909',
	date_sort: 19090101,
	credit: 'Victor Talking Machine Company. Out of copyright.',
	image: null,
	media: {
		id: 'fisk-swing-low-1909',
		type: 'audio',
		captions: false,
		lines: LINES.filter(([at]) => at >= START).map(([at, end, text]) => ({ at, end, speaker: 'The quartet', text }))
	}
});
const wholeSong: ExhibitItem = {
	...song,
	media: { ...song.media!, lines: LINES.map(([at, end, text]) => ({ at, end, speaker: '', text })) }
};

const entry = <T>(thing: T, caption = ''): Entry<T> => ({ thing, caption });

export function sample(look: Look = 'light'): ShownExhibit {
	return {
		path: '/x/atlanta-at-paris',
		title: 'Atlanta at the Paris Exposition',
		subtitle: 'Photographs and drawings sent to France in 1900',
		summary:
			'In 1900 a group of Black scholars, students and photographers filled one corner of a world’s fair with their own account of themselves. Much of what they sent was made in Atlanta.',
		credits:
			'The photographs come from albums that W. E. B. Du Bois compiled for the exposition. They are held by the [Library of Congress](https://www.loc.gov/pictures/collection/anedub/).\n\nThe names of people and of the photographer follow the research recorded in the Library’s catalog.',
		look,
		cover: nine,
		archive: 'The sample archive',
		collection: { slug: 'paris-1900', title: 'Paris, 1900' },
		blocks: [
			{
				kind: 'text',
				layout: 'large',
				title: '',
				body: 'The exhibit stood in the Palace of Social Economy. Visitors turned through hinged panels of hand-colored drawings and leafed through albums of photographs, most of them without names.'
			},
			{
				kind: 'section',
				anchor: 'the-photographer',
				layout: 'plain',
				title: 'The photographer on Summit Avenue',
				body: 'Thomas E. Askew ran a studio in his home. Many of the portraits in the albums are now credited to him, although the albums themselves did not name him.',
				cover: null
			},
			{ kind: 'item', layout: 'wide', title: '', body: '', item: entry(ensemble, 'The group sat for Askew in his own studio. The painted backdrop also appears in portraits of his children.') },
			{
				kind: 'text',
				layout: 'column',
				title: 'Finding the names',
				body: 'For most of a century these pictures were shown without a photographer. Researchers matched **backdrops, chairs and curtains** across the albums to show which were made in one room.\n\nThe work continues. If you recognize someone, the full record of each picture has a way to say so.'
			},
			{
				kind: 'gallery',
				layout: 'wall',
				title: 'Portraits and gatherings',
				body: '',
				items: [entry(askew), entry(daughter), entry(usher, 'She was a student in the preparatory school when this was made.'), entry(four), entry(proctor), entry(church, 'Reverend Proctor stands seventh from the left.'), entry(baseball), entry(drugstore)]
			},
			{
				kind: 'item',
				layout: 'beside-left',
				title: 'A carriage and its owners',
				body: 'David Tobias Howard was an undertaker. He sits here with his mother and his wife, outside a house shaded by large trees.\n\nPictures of property were chosen with care. They answered a claim, common at the time, that Black Georgians owned nothing.',
				item: entry(carriage)
			},
			{ kind: 'section', anchor: 'the-drawings', layout: 'cover', title: 'Drawn by hand, in color', body: 'Du Bois and his students drew more than sixty sheets in ink and watercolor. They turned census tables into shapes that could be read from across a room.', cover: property },
			{
				kind: 'gallery',
				layout: 'strip',
				title: 'Six sheets',
				body: '',
				items: [entry(acres), entry(furniture), entry(rural, 'The red spiral stands for people living in the country.'), entry(occupations), entry(counties), entry(property)]
			},
			{ kind: 'item', layout: 'beside-right', title: 'The first sheet', body: 'The series opens with a map of the Atlantic, and a star for Georgia.', item: entry(title) },
			{ kind: 'compare', layout: 'side', title: 'Two ways to show growth', body: 'Both sheets show property in Georgia over the same years.', items: [entry(acres, 'A bar for every year from 1874 to 1899.'), entry(furniture, 'A few chosen years, wound into a spiral.')] },
			{ kind: 'item', layout: 'full', title: '', body: '', item: entry(home, 'Some of the photographs show homes, businesses and churches rather than faces.') },
			{ kind: 'section', anchor: 'in-their-words', layout: 'plain', title: 'In their own words', body: '', cover: null },
			{
				kind: 'quote',
				layout: 'large',
				body: 'We have thus, it may be seen, an honest, straightforward exhibit of a small nation of people, picturing their life and development without apology or gloss, and above all made by themselves.',
				attribution: 'W. E. B. Du Bois',
				item: article,
				start: null
			},
			{
				kind: 'recording',
				layout: 'player',
				title: 'A song from the same years',
				body: 'The quartet from Fisk University recorded this in 1909. Fisk also sent work to the Paris exhibit.',
				item: entry(song),
				start: START,
				end: END
			},
			{ kind: 'quote', layout: 'column', body: 'I looked over Jordan and what did I see, coming for to carry me home.', attribution: 'Fisk University Jubilee Quartet', item: song, start: 97 },
			{ kind: 'section', anchor: 'where-and-when', layout: 'plain', title: 'Where and when', body: '', cover: null },
			{
				kind: 'map',
				layout: 'wide',
				title: '',
				body: '',
				places: [
					entry({ id: 'university', name: 'Atlanta University', summary: 'The steps in several of the photographs are here.', point: { lat: 33.7553, lng: -84.4073, approximate: false } }),
					entry({ id: 'church', name: 'First Congregational Church', summary: 'Reverend Proctor’s church.', point: { lat: 33.7569, lng: -84.3829, approximate: false } }, 'The present building is from 1908, after the photograph.'),
					entry({ id: 'summit', name: 'Summit Avenue', summary: 'Askew’s home and studio.', point: { lat: 33.76, lng: -84.37, approximate: true } }),
					entry({ id: 'howard', name: 'The Howard family home', summary: 'The house behind the carriage.', point: null })
				]
			},
			{
				kind: 'timeline',
				layout: 'line',
				title: 'From the studio to the fair',
				body: '',
				items: [entry(article, 'Du Bois describes the exhibit for American readers.'), entry(students), entry(song), entry(rural), entry(letter)]
			},
			{ kind: 'section', anchor: 'more-to-see', layout: 'plain', title: 'More to see', body: '', cover: null },
			{ kind: 'gallery', layout: 'grid', title: '', body: '', items: [entry(usher), entry(baseball), entry(letter), entry(title), entry(students), entry(counties)] },
			{ kind: 'item', layout: 'wide', title: 'The whole recording', body: '', item: entry(wholeSong) }
		]
	};
}
