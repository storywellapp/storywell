# Design

Storywell should feel like a good reading room: quiet, well lit, and serious about what it holds. The records are the subject. The interface stays out of their way.

## The system

**The wall.** Items hang from a shared baseline on a plain ground, like objects in a gallery. There are no cards, shadows or boxes around content. An item with no image stands as a catalogue slip.

**The label.** An item page pairs the object with a museum wall label: a short, ordered set of facts beside it.

**The ledger.** Sections sit against a thin rule, with mono labels in the margin to its left, as in an account book. This keeps long pages easy to scan, and it collapses cleanly on a phone.

**The mark.** Rings seen from above a well. The same shape as a circle of people.

## Type

- **Newsreader** for titles and reading. It has real optical sizes, so it stays fine at display sizes and sturdy in text.
- **Instrument Sans** for controls and short interface text.
- **IBM Plex Mono** for numbers and labels, the voice of the catalogue.

All three are open source and served from the site itself, so no font request leaves the archive.

## Colour

Off-white ground, near-black ink, and one accent: an oxide red, the colour of ledger rules and archival stamps. Installers can change it in Settings. Dark mode follows the visitor's device. Colour never carries meaning alone.

## Plain words

Interfaces for archives can drift into jargon. Storywell says "Who can see this" and "Ask for access". Filters read as a sentence: *Showing every kind of item about anything from any time.* When a choice has consequences, the page says them in a full sentence.

## For everyone

Many stewards will be older, and many will be on a phone.

- Controls are at least 44 pixels tall
- Body text is large, and nothing depends on hover
- Reading and searching work without JavaScript, apart from the page-image viewer, and every document has a text version
- Focus is always visible, and motion stops if the device asks for less
- There is a text version of every document, for screen readers and slow connections

## What we learned from other products

Studied on [Mobbin](https://mobbin.com/):

- **Museum of the Human Web:** objects on white, with Exhibits, Index and Timeline views. Our wall comes from here.
- **Dovetail:** plain filters and calm search results, with highlights that do not shout.
- **Basecamp:** search that shows the sentence, not just the title.
- **Aboard and Deel:** a document beside a panel of facts and its approval steps.
- **Amie and Dropbox Dash:** access written in full sentences, with the consequence stated.
- **Reddit's moderator queue:** tabs for what needs attention, and an obvious next action.
- **Family and DocuSign:** one clear passkey button, and honest words about what happens next.
