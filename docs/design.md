# Design

Storywell should feel like a good reading room: quiet, well lit, and serious about what it holds. The records are the subject. The interface stays out of their way.

## The system

**The wall.** Items hang from a shared baseline on a plain ground, like objects in a gallery. There are no cards, shadows or boxes around content. An item with no image stands as a catalog slip.

**The label.** An item page pairs the object with a museum wall label: a short, ordered set of facts beside it.

**The ledger.** Sections sit against a thin rule, with mono labels in the margin to its left, as in an account book. This keeps long pages easy to scan, and it collapses cleanly on a phone.

**The transcript.** An interview plays like a radio programme with its script: one round control, a quiet line for the recording with private stretches hatched, and the transcript beside it in the reading face. The line being spoken carries a thin accent rule, and the page follows the voice unless the reader is scrolling.

**The drawn map.** Places sit on a faint grid, with a scale and a north arrow, the way a surveyor's sketch does. When a steward asks for streets, they are drawn underneath in the same hand: pale lines as wide as the street, a name once where there is room, and never a tile from a map company. Approximate places are a dashed, hatched area. Tours number their stops and join them with a dotted walking line.

**The walk.** One thing at a time: on the way, where to go and one large button; at the stop, one large round Play button, and the words set in the reading face as they are said. Walking it and taking it from home are offered side by side, at the same size.

**The story.** A single reading column in the serif, with items set as figures with mono labels, quotes hung on an accent rule, and places as small cards.

**The exhibit.** Rooms on one page, in a light, paper or dark setting that the steward picks. Pictures hang whole, never cropped, each with its label: title, maker and date, caption, credit, and a link to the full record. Only the small covers in lists of exhibits and stories are cropped. On another website the exhibit takes the typeface, text size and color of the page around it.

**The covered picture.** Where there is a note before viewing, the note stands in the picture's place, with a button to show it and another to cover it again. It works without JavaScript.

**The mark.** Rings seen from above a well. The same shape as a circle of people. It doubles as the pin for a place. An owner can put their own logo in its place at the top of the site.

## Type

- **Newsreader** for titles and reading. It has real optical sizes, so it stays fine at display sizes and sturdy in text.
- **Instrument Sans** for controls and short interface text.
- **IBM Plex Mono** for numbers and labels, as on a catalog card.

All three are open source and served from the site itself, so no font request leaves the archive.

## Color

Off-white ground, near-black ink, and one accent: an oxide red, the color of ledger rules and archival stamps. Installers can change it in Settings. Dark mode follows the visitor's device. Colour never carries meaning alone.

## Plain words

Interfaces for archives can drift into jargon. Storywell says "Who can see this" and "Ask for access". Filters read as a sentence: *Showing every kind of item about anything from any time.* When a choice has consequences, the page says them in a full sentence.

## For everyone

Many stewards will be older, and many will be on a phone.

- Controls are at least 44 pixels tall
- Body text is large, and nothing depends on hover
- Reading and searching work without JavaScript, apart from the page-image viewer. So do exhibits. JavaScript adds zooming, and a transcript that follows the voice
- Focus is always visible, and motion stops if the device asks for less
- A document whose words have been read or typed has a text version, for screen readers and slow connections. Words that software read from a scan say so until a steward has checked them
- Stewards are asked to say what each picture shows, for people who cannot see it

## What we learned from other products

Studied on [Mobbin](https://mobbin.com/):

- **Museum of the Human Web:** objects on white, with Exhibits, Index and Timeline views. Our wall comes from here.
- **Dovetail:** plain filters and calm search results, with highlights that do not shout.
- **Basecamp:** search results that show the sentence as well as the title.
- **Aboard and Deel:** a document beside a panel of facts and its approval steps.
- **Amie and Dropbox Dash:** access written in full sentences, with the consequence stated.
- **Reddit's moderator queue:** tabs for what needs attention, and an obvious next action.
- **Family and DocuSign:** one clear passkey button, and honest words about what happens next.

Familiar patterns, used on purpose for the second round of features:

- **A setup checklist that ticks itself**, as many products use for onboarding, on the Queue.
- **A transcript that follows the voice**, as in podcast and interview tools, with every line a way back into the recording.
- **A block editor with a few kinds of block**, moved up and down rather than dragged, so it works with a keyboard and on a phone.
