# Architecture

## The idea

Storywell is built so the records can outlast the software. It keeps files by fingerprint in plain object storage, keeps the catalog in plain SQL tables, and can write all of it out in a format libraries already use.

```
Browser
  │  reads PDFs and printed scans, fingerprints files,
  │  makes thumbnails and web copies, reads spreadsheets,
  │  records interviews (kept in IndexedDB as they go), draws maps
  ▼
Cloudflare Worker (SvelteKit)
  │  hooks.server.ts   signs people in, sets security headers
  │  access.ts         every access decision
  ├─ D1          catalog, search index, history
  ├─ R2          files, private, named by SHA-256
  └─ Workers AI  speech recognition for draft transcripts, off by default
Daily job: checks stored files, deletes expired contact details
```

## Layout

| Path | What is there |
|---|---|
| `migrations/` | The schema. The app applies new files itself |
| `src/lib/server/access.ts` | The access rules. Read this first |
| `src/lib/server/` | Items, search, files, audit, auth, export |
| `src/lib/server/interviews.ts` | Consent, the narrator's review and terms, transcripts |
| `src/lib/server/transcripts.ts`, `speech.ts` | Drafting, checking and editing transcripts. `speech.ts` is the only place that sends sound to speech recognition |
| `src/lib/server/alerts.ts` | Email alerts: what is waiting, who is told, and the row in `alert_sent` that is made before an email goes, so that nobody is told twice |
| `src/lib/server/mail.ts`, `smtp.ts` | How an email leaves. `mail.ts` is the only place that sends one. `smtp.ts` speaks to a mail server over `cloudflare:sockets`, which `server/sockets.mjs` replaces on Node.js |
| `src/lib/server/helpers.ts`, `helper-calls.ts` | Help from software: the switches, what an item allows, the monthly count and the drafts. `helper-calls.ts` is the only place that sends a picture or text to a model |
| `src/lib/server/meaning.ts`, `item-words.ts` | Search by meaning: what may be read, reading it in portions, and finding what is close. `item-words.ts` gives it and the word search the same words. `shared/meaning.ts` is the arithmetic |
| `server/meaning.mjs`, `meaning-worker.mjs` | The model for it on a computer of one's own: fetched when an owner turns it on, and run in a thread |
| `src/lib/server/rights.ts`, `src/lib/shared/basis.ts` | Why a thing may be here, permissions and their conditions, requests to use something and the answers |
| `src/lib/server/elsewhere.ts` | Reading a record at four other places, when a steward presses the button |
| `src/lib/shared/cite.ts`, `cite-files.ts` | A citation in words, and as RIS, BibTeX and CSL |
| `src/lib/server/gatherings.ts`, `limits.ts` | Gatherings, their notes, and what people send. `limits.ts` holds the limits that no steward can go past, and every way of opening an item asks it first |
| `src/lib/server/guests.ts`, `gathering-report.ts` | The way in for another organization, and reports made for one reader |
| `src/lib/shared/clean.ts` | Taking places, names and dates out of pictures in the browser, and saying so when it cannot |
| `src/lib/server/review.ts` | Two-steward review for exhibits, stories, places and tours |
| `src/lib/server/bulk.ts` | One decision about many items, up to 100 in a request, each under its own rules |
| `src/lib/server/files.ts` | Which bytes a viewer gets, and the only way bytes leave storage |
| `src/lib/server/public-files.ts` | The same choice for an anonymous visitor, in SQL, for lists |
| `src/lib/server/scans.ts` | Web copies, locations in photographs, page order, words in scans |
| `src/lib/server/imports.ts`, `spreadsheet.ts` | Bringing in a spreadsheet, undoing it, and the stewards' download |
| `src/lib/server/fields.ts` | An organization's own fields, public and private |
| `src/lib/server/exhibits.ts`, `src/lib/exhibit/` | What each reader sees of an exhibit, and the view that draws it here and on other websites |
| `src/lib/server/embed.ts` | Showing public pages on other websites |
| `src/lib/server/iiif.ts`, `oai.ts` | Answers for museum viewers and library harvesters |
| `src/lib/server/owner.ts` | Handing the archive to a new owner |
| `src/lib/server/stories.ts`, `places.ts` | What each reader may see of a story, a place, a tour or a marker |
| `src/lib/server/tours.ts`, `tour-desk.ts` | A tour with its voices, pictures and sources, as one reader may see it, and what a steward may save |
| `src/lib/server/basemap.ts`, `streets.ts` | The map of the streets. `basemap.ts` is the one place that asks Protomaps for anything, and only when a steward presses the button. `streets.ts` decides which points a map may be made around, and keeps the plain drawing |
| `src/lib/shared/looks.ts`, `front.ts`, `color.ts` | The looks, the palettes, the typefaces and the parts of the home page. Colors are worked out in OKLab so that words stay readable in any color a person picks. `/desk/look` edits them, and `server/look.ts` puts them on every page |
| `src/lib/map/` | The map a visitor can move, on MapLibre, with a plain drawing where it cannot run |
| `src/lib/tour/` | The walk: one player for every stop, loading ahead, then and now, looking around, and the service worker that opens a started walk again without a signal for a day |
| `src/lib/room/` | Exhibits as rooms, and scanned objects. `hang.ts`, `size.ts` and `glb.ts` are plain functions with unit tests. `scene/` draws, with three.js |
| `static/vendor/pannellum/` | Pannellum, unchanged, with its licence. Fetched only when a visitor looks around in a picture |
| `src/lib/i18n/` | Visitor pages in other languages. Its README has the glossary and how to add a language. `src/lib/server/speech-of-page.ts` decides the language of each request |
| `src/lib/shared/` | Code used on both sides: dates, names, vocabularies, transcripts, geography, Markdown |
| `src/lib/shared/bring/` | Reading what other programs export: XML, HTML, Word, DBF, JSON and ZIP files, the words inside pictures, and the steps for each program. It all runs in the browser and treats every file as hostile |
| `docs/stewards-guide.md` | The guide. The Desk renders this file, so edit it here |
| `src/lib/client/` | Browser-only work: passkeys, reading and uploading files, web copies, reading printed words |
| `src/routes/` | Public pages, `/desk` for stewards, `/embed`, `/iiif`, `/oai`, `/api/export` |
| `bin/storywell.mjs` | The export and verify tool. It has no dependencies, and every archive hands it out at `/storywell.mjs` |
| `worker/index.ts` | Wraps the app to add the daily job, and reads harvesters' form requests as links |
| `tests/` | Unit tests, and end-to-end tests on the real runtime |

## Rules for changing the code

1. **All access decisions go in `access.ts`.** A route that needs a rule calls it. A new rule gets both a function and a SQL form, and the test that compares them.
2. **Refusals look like 404s.** Never tell a visitor that something exists and is hidden.
3. **Anything that lists items goes through `recordClause`, and anything that shows file content goes through `fileClause`.** Page text is file content, and so are thumbnails, transcript lines and quotes. Exhibits, stories, gatherings, places and tours go through `entityClause`, and a gathering's notes through `noteClause`.
4. **Bytes are chosen by `chooseFile`.** It decides whether a viewer gets the original, the web copy, the public copy, or nothing. Never stream a file another way. Lists for other systems use `openFileClause` in `public-files.ts`, the same rule in SQL. A unit test compares the two across every combination of location, web copy, public copy, private lines and access.
5. **Where a place is comes from `shownPoint`.** Its exact coordinates never leave the server for anyone but stewards.
6. **Add to the history** whenever something changes what people can see, or removes something.
7. **Never render stored text as HTML.** Markdown is parsed into plain data and rendered as text, and links are limited to web, mail and same-site addresses.
8. **Answer other systems as a stranger.** `/embed`, `/iiif` and `/oai` never look at who is signed in.
9. **Never show an unchecked draft.** Every query that shows a transcript line to a visitor goes through `shownCue` or `checkedCue` in `cues.ts`. Nothing public reads `helper_draft` or `helper_suggestion`.
10. **Add a dependency only if you must.**

### Words on the screen

Every sentence a visitor can see goes through `t('…')`, with the English sentence as its key. A unit test fails when one has no translation.

- The language belongs to a request. It is in `event.locals.t` on the server and in Svelte's context in components, and never in a variable of a module, because one copy of the program answers many people at once.
- It comes from `?lang=`, then the `lang` cookie, then `Accept-Language`, then the archive's own language, and only from the languages the owner offers. When there is more than one, every page has `Vary: Cookie, Accept-Language` and may not be kept by a shared cache.
- The Desk, `/embed`, `/iiif`, `/oai` and `/api` are always in English and ignore all of these.
- Errors are written in English with `phrase('…')` and translated where they are shown. The database and the history are in English.
- Sentences about consent, rights and removal use `<T … both />`, which keeps the English under the translation until the owner has written down who read it. `src/lib/shared/choices.ts` holds what people are asked, and the history keeps that English with `shown_in`, the language of the page.

## Interviews

An interview is an item with an `interview` row beside it. The row holds how the narrator agreed, the hash of their review link, their review status and their terms. The terms are limits. `applyTerms` closes the lines and stretches they chose, lowers file access if they asked for stewards only, and extends any closing date. It never opens anything. `submitItem` and `approveItem` refuse an interview that the narrator has not approved.

Transcript lines live in `cue`, each with times and a `restricted` flag. A narrator's private stretches are kept as time ranges, so they stay private even when stewards replace the transcript. `access_copy` holds the public copy of a recording. When a file has private lines and no copy, `chooseFile` gives non-stewards nothing.

A draft written by software is a file whose `text_source` is `machine` and whose `text_checked_at` is empty. `draftState` reads every switch before any sound is sent: the collection's setting, the narrator's answer and, for a deposit, the depositor's. The browser cuts the recording into pieces of up to a minute and leaves out private stretches. The server checks each piece again.

## Rights and permission

`item.basis` is the reason a thing may be here. For `permission`, `item.permission_id` points to a `permission` row with the owner, the state and the end date. Triggers in `0019` keep `item.open_until` in step with it: a date in the past closes the files, and no permission at all counts as closed. The access rules read that one column, in SQL and in code, so nothing has to run on the day a permission ends. `item.small_only` and `item.here_only` limit the files to the web copy and to this website.

A request to use something is a `request` row, and its answer a `permit`. The person who asked reads it at a private address, whose token is kept as a hash.

## Gatherings and guests

A `gathering` is reviewed like a story. Each `gathering_note` has readers of its own (`open`, `group`, `stewards`), so a public page can hold notes that only the group sees. `noteClause` decides. A new note on a published gathering waits for a second steward without hiding the page.

A `contribution` is what one person sent through a `gathering_link`. `widest` is the furthest it may go. `sharingLimits` compares that, and `gathering.wait_until`, with what somebody is about to open. `submitItem`, `approveItem`, bulk changes and access changes all call it.

A guest is an anonymous viewer whose `circles` holds one circle. `withGuestLink` adds it from a cookie, in `hooks.server.ts`, for every address except `/embed`, `/iiif` and `/oai`. Nothing else in the program knows about guests, so every rule for circles holds for them too.

## Scans and photographs

`rendition` holds the web copy of a picture. `file.location` says whether the file carries the place where it was taken: 0 for no, 1 for yes, 2 for could not tell, 3 for a street or an address that somebody typed, and empty when nobody has looked. `checkLocation` reads the stored bytes on the server, so the answer does not depend on the browser that sent them. Unless a steward sets `original_open`, visitors get the web copy of a file marked 1, 2 or 3, or nothing.

The browser of the person who adds a picture makes its small copies. `openPicture` asks the browser first. A TIFF or a phone’s HEIC that the browser cannot open is read in a worker, `src/lib/picture/worker.ts`, so that the page does not freeze. The TIFF reader is ours. HEIC is read by libheif (LGPL 3, `static/licenses/libheif.txt`), which this archive serves and which is fetched only when it is needed. Both hand back a copy of at most 4096 pixels, in the colors of the web, and never the whole picture.

Printed words read by software are `passage` rows whose `source` is `machine`. Software never replaces words that a person typed. Drafts of handwriting are kept apart, in `helper_draft`, and become `passage` rows only when a person has checked them. [Help from software](helpers.md) has the rest.

## Exhibits

An `exhibit` has ordered `exhibit_block` rows. A block of the kind `section` opens a room, and everything after it belongs to that room. `exhibit_entry` holds the items or places in a block, each with a caption. `exhibitFor` builds the exhibit for one reader: entries they may not see drop out, and a block with nothing left goes with them. A quote that repeats a private line is left out too.

The full export saves each exhibit in `data/exhibits`, as JSON and as a page any browser can open.

### Rooms and scans

A room is drawn from the same `ShownExhibit` as the page, so it cannot show anything the page would not. `hang()` takes an exhibit and gives back positions in meters. Nothing in it draws, and there is no editor, so there is nothing to store but a switch and a choice of size on `exhibit`, and `height_mm` and `width_mm` on `item`.

three.js (MIT, `static/licenses/three.txt`) is fetched only when somebody opens a room or a scan. Light is worked out when a room is built and kept in small textures, so no lights are computed while walking. Only this room and the next are in memory, and nothing is drawn unless something changed. Keep a view under 150 draw calls; the canvas says how many the last one took in `data-calls`.

The canvas is hidden from screen readers. Everything it shows is also in the panel beside it, as ordinary HTML. If 3D cannot start, or stops, the visitor goes to the exhibit's page with `?room=no`.

A GLB is known by its ending and first four bytes, and noted in `file_view`. Before three.js sees one, `readGlb` checks every count and range, refuses addresses and packed formats, and rebuilds the file from only the parts that make a shape and its colors. Its pictures load through an image element, so `connect-src` stays `'self'`.

## Other websites

| Address | What it does |
|---|---|
| `/embed/v1.js` | The script that defines `<storywell-embed>` |
| `/embed/v1/show` | One public page, as HTML or as data |
| `/embed/v1/file` | Its pictures, recordings and captions |
| `/embed/frame` | The same page for a frame, where scripts are not allowed |
| `/embed/v1/pass` | Files for that frame, with a signed pass that lasts 12 hours |
| `/embed/oembed` | Turns a pasted address into a frame, for WordPress and others |

A tour is made into the same blocks as an exhibit (`showTour` in `embed.ts`), from what `loadTour` gives a stranger. `exhibit/way.ts` draws its map on the server.

`collection.embed_sites` lists the websites that may ask. `["*"]` means any, and that is also what turns on `/iiif`. The list is checked against the `Origin` header, or by `frame-ancestors` for a frame. [Showing your archive on your website](embedding.md) has the details.

## Imports and own fields

The browser reads the spreadsheet and sends rows in batches. Each import is an `import_batch`, the file names each row gave are in `import_names`, and its items carry `import_id`, so it can be undone. A draft with a line of its own in the history, or one that something else points to, is kept.

`field` and `item_field` hold an organization's own facts. A field with `shown = 0` is read only by the Desk, the stewards' spreadsheet and the full export.

`item.local_id` is the organization's own number, and `item.series` groups items. `collection.kind` sets the advice a collection opens with, and `collection.features` the parts that are switched on.

## Places and maps

`place` keeps exact coordinates and a precision: exact, approximate or hidden. `shownPoint` turns them into what a visitor may know. Approximate areas are shaded only where they fit the map's scale. When a steward asks, `server/basemap.ts` copies the squares around the public places out of Protomaps' free map of the world into one PMTiles file (`base_map`), and MapLibre draws it in the reader's browser from `/map/[id]`. No other server is asked when somebody looks at a map. The steward's browser reads the same file (`map/squares.ts`) to find the way from stop to stop (`shared/route.ts`, `tour_route`) and to make the plain map for paper, old browsers and other websites (`shared/streets.ts`, `street_map`). `old_map` lays a picture of an old map over today's streets. Tours are ordered `tour_stop` rows, and a stop at a place the reader may not see drops out. A stop's voice and pictures go through `exhibitItems`, the same checks as an exhibit's. The walk (`/c/[slug]/tours/[tour]/walk`) holds the whole tour in one page and works out arrival in the browser (`shared/walk.ts`): no request carries a location. A map, its plain drawing and a way are kept with the public points they were made around, and shown only while all of those points are still public. `BASEMAP_URL` points an installation at another PMTiles file in the Protomaps layout. Markers are short codes that redirect to their target through the same access rules, and nothing about a scan is stored.

## Standards

- **Dublin Core:** item fields follow it, and OAI-PMH serves `oai_dc` and `oai_qdc`.
- **RightsStatements.org:** the rights field uses their twelve statements, less the EU-only one.
- **OAI-PMH 2.0:** `/oai`, for aggregators such as state digital libraries and the Digital Public Library of America. Only fully public records appear. Records that stop being public are announced as deleted. The table `harvested` remembers the numbers that were given out.
- **IIIF Presentation 3.0:** `/iiif`, for viewers at museums and libraries. It answers only for collections that any website may show.
- **schema.org:** facts for search engines on each public item page.
- **BagIt (RFC 8493):** the export format.
- **WebVTT and SRT:** transcripts in, captions out.
- **PDF/A:** recommended before upload, using OCRmyPDF, which also adds a text layer to scans.
- **NDSA Levels of Digital Preservation:** the Safekeeping page aims at Level 2: three copies, one in a separate location, with fixity checks.

[Working with other museum and library systems](standards.md) says what each address gives.

## Search

`search` is an FTS5 table with one row per item record, one per page of text, and one per minute or so of an interview's open transcript lines. Each row carries a scope: record rows obey record access, and page and transcript rows obey file access. A fourth scope, `desk`, holds private fields. Only the item list in the Desk reads it, and only for stewards. Private transcript lines and unchecked drafts are never indexed, and a narrator can keep their words out of search altogether. The query checks both, so a snippet the viewer may not read is never built. Names are matched separately, using normalized spellings, edit distance, and American Soundex.

### Search by meaning

Off until the owner turns it on at `/desk/settings/meaning`. EmbeddingGemma 2 turns a record, a page or a minute of talk into numbers. The first 256 are kept, one byte each, in `meaning`. `searchMeaning` finds the closest and puts them under the word search, never among it.

**What is read.** Only words that the word search holds for the same audience, from `RECORD_WORDS`, `pagesOf` and `stretchesOf`. If private words were read, the order of the results would give them away, even with the text hidden. On Cloudflare the words leave the database, so only what an anonymous visitor can see is read there. On a computer of one's own every published item is read, and `recordClause` and `fileClause` decide who finds it. An interview's or a depositor's no to software counts, as in `helpers.ts`.

**When words change.** Triggers in `0014_meaning.sql` delete the numbers in the same transaction and put the item in `meaning_todo` with a new mark. Numbers are kept only if the mark is still the one they were read under. A new table or column whose words are searched needs a trigger there. The hourly job, any save in the Desk and the open settings page work through the queue.

**Speed.** `meaning_pack` holds one bit for each number, 1,024 rows in one, so a search over 20,000 texts reads 20 rows and not 20,000. The 200 closest by bits are then put in order by their bytes. In Node.js on an Apple M4, 20,000 rows took 2.2 ms of processor time and 60,000 took 5 ms. That leaves out drawing the page and the model.

**Two homes.** The full model at Cloudflare and the smaller one here give numbers that are alike (0.989 on average, 0.976 at worst, on 56 sentences) but not the same. The setting `meaning` names the home, and an archive that moves reads everything again. Copies leave the numbers out.

## Tests

```bash
npm run check      # types
npm test           # unit tests, including the rule agreement check
npm run test:e2e   # the real Workers runtime, with a software passkey
```

The end-to-end suite plants marked secrets in restricted items and fetches every public route as an anonymous visitor. Add new public routes to its list.
