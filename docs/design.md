# Design

An archive should look like it belongs to the people who keep it. Storywell gives them a finished page to begin with, large pictures, and choices that are hard to get wrong. The pictures, the voices and the names are what people came for, so they are big, and the controls stay small and out of the way.

## The looks

An owner starts from one of six looks and can stop there.

| Look | What it is like | Good for |
|---|---|---|
| **Front porch** | Warm and friendly, with round corners | Families, churches, neighborhood groups |
| **Gallery** | White walls and plain type | Museums and mixed collections |
| **Night** | Dark, wide and cinematic | Photographs, film and music |
| **Reading room** | Cream paper and a book typeface | Letters, minutes and other documents |
| **Poster** | Big type and strong color | Movements, music, local history |
| **Studio** | Large pictures, small type, few words | One artist or photographer |

Everything in a look can be changed: the colors, the typeface for titles and the one for reading, the corners, how pictures are laid out, light or dark, what the home page opens with, and which parts follow in which order. The preview beside the choices is the archive's own home page.

A look is a small set of values (`src/lib/shared/looks.ts`) that every page takes its colors, type and corners from. New pages use those values and never a fixed color or typeface, so that they work in all six.

**Colors stay readable.** Someone who picks the yellow from their logo gets that yellow on buttons and large shapes, and a darker shade of it for words. This is worked out when the color is picked (`src/lib/shared/color.ts`), for light and dark pages.

## The pages

**The opening.** The home page begins with pictures from the archive: one that fills the screen, a wall of them drifting past, or one beside the name. There is always a button to pause, and nothing moves for people whose device asks for less motion.

**The wall.** Lists of items hang close together, in rows of equal height, in columns, or as squares, whichever the owner picks. Only squares crop a picture. An item with no picture is a card with its title.

**The item.** The object is large, with the facts beside it. Below it, the people, the places and other items like it, so that there is always somewhere to go next.

**The transcript.** An interview plays like a radio programme with its script: one round control, a quiet line for the recording with private stretches hatched, and the transcript beside it in the reading face. The line being spoken carries a thin accent rule, and the page follows the voice unless the reader is scrolling.

**The map.** Streets, buildings, water and parks in the archive's own colors, which visitors can move, tilt and come closer to. The archive keeps the map itself, so no map company learns who looked at what. Where it cannot run, a plain drawing with the same places stands in. Approximate places are a shaded area. An old map can lie on top of today's streets, with a slider between the two.

**The walk.** The map fills the phone. The way is drawn along the streets, and the next stop is always at the bottom, with how far it is and in which direction. At a stop, the old picture fills the screen and its story opens by itself. Walking it and taking it from home are offered side by side.

**The story.** A single reading column in the serif, with items set as figures with mono labels, quotes hung on an accent rule, and places as small cards.

**The exhibit.** Rooms on one page, in a light, paper or dark setting that the steward picks. Pictures hang whole, never cropped, each with its label: title, maker and date, caption, credit, and a link to the full record. Only the small covers in lists of exhibits and stories are cropped. On another website the exhibit takes the typeface, text size and color of the page around it.

**The covered picture.** Where there is a note before viewing, the note stands in the picture's place, with a button to show it and another to cover it again. It works without JavaScript.

**The mark.** Rings seen from above a well, or a circle of people. It is Storywell's own sign, and an owner can put their logo in its place at the top of the site.

## Type

Ten typefaces come with Storywell: nine for titles and five for reading, with some in both lists. All are open source and served from the archive itself, so no font request leaves it. Atkinson Hyperlegible is there for archives whose visitors have low vision. A page in Vietnamese uses the closest typeface that has all of its letters.

## Motion

Motion shows where something came from or that something changed: a picture grows into its page, a stop slides up when you arrive, a panel opens from its button. It is short, it never delays reading, and it is off for people whose device asks for less.

## Plain words

Interfaces for archives can drift into jargon. Storywell says "Who can see this" and "Ask for access". Filters read as a sentence: *Showing every kind of item about anything from any time.* When a choice has consequences, the page says them in a full sentence.

## For everyone

Many stewards will be older, and many will be on a phone.

- Controls are at least 44 pixels tall
- Body text is large, and nothing depends on hover
- Reading and searching work without JavaScript, apart from the page-image viewer. So do exhibits. JavaScript adds zooming, and a transcript that follows the voice
- Focus is always visible
- A document whose words have been read or typed has a text version, for screen readers and slow connections. Words that software read from a scan say so until a steward has checked them
- Stewards are asked to say what each picture shows, for people who cannot see it

## What we learned from other products

Studied on [Mobbin](https://mobbin.com/):

- **Museum of the Human Web:** objects on white, with Exhibits, Index and Timeline views.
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
