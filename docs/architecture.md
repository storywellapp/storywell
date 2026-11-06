# Architecture

## The idea

Storywell is built so the records can outlast the software. It keeps files by fingerprint in plain object storage, keeps the catalog in plain SQL tables, and can write all of it out in a format libraries already use.

```
Browser
  │  reads PDFs, fingerprints files, makes thumbnails,
  │  records interviews (kept in IndexedDB as they go), draws maps
  ▼
Cloudflare Worker (SvelteKit)
  │  hooks.server.ts   signs people in, sets security headers
  │  access.ts         every access decision
  ├─ D1   catalog, search index, history
  └─ R2   files, private, named by SHA-256
Daily job: checks stored files, deletes expired contact details
```

## Layout

| Path | What is there |
|---|---|
| `migrations/` | The schema. The app applies new files itself |
| `src/lib/server/access.ts` | The access rules. Read this first |
| `src/lib/server/` | Items, search, files, audit, auth, export |
| `src/lib/server/interviews.ts` | Consent, the narrator's review and terms, transcripts |
| `src/lib/server/review.ts` | Two-steward review for stories, places and tours |
| `src/lib/server/stories.ts`, `places.ts` | What each reader may see of a story, a place, a tour or a marker |
| `src/lib/shared/` | Code used on both sides: dates, names, vocabularies, transcripts, geography, Markdown |
| `docs/stewards-guide.md` | The guide. The Desk renders this file, so edit it here |
| `src/lib/client/` | Browser-only work: passkeys, reading and uploading files |
| `src/routes/` | Public pages, `/desk` for stewards, `/oai`, `/api/export` |
| `bin/storywell.mjs` | The export and verify tool. It has no dependencies |
| `worker/index.ts` | Wraps the app to add the daily job |
| `tests/` | Unit tests, and end-to-end tests on the real runtime |

## Rules for changing the code

1. **All access decisions go in `access.ts`.** A route that needs a rule calls it. A new rule gets both a function and a SQL form, and the test that compares them.
2. **Refusals look like 404s.** Never tell a visitor that something exists and is hidden.
3. **Anything that lists items goes through `recordClause`, and anything that shows file content goes through `fileClause`.** Page text is file content, and so are thumbnails, transcript lines and quotes. Stories, places and tours go through `entityClause`.
4. **Bytes are chosen by `chooseFile`.** It decides whether a viewer gets the original, the public copy, or nothing. Never stream a file another way.
5. **Where a place is comes from `shownPoint`.** Its exact coordinates never leave the server for anyone but stewards.
6. **Add to the history** whenever something changes what people can see, or removes something.
7. **Never render stored text as HTML.** Markdown is parsed into plain data and rendered as text, and links are limited to web, mail and same-site addresses.
8. **Add a dependency only if you must.**

## Interviews

An interview is an item with an `interview` row beside it. The row holds how the narrator agreed, the hash of their review link, their review status and their terms. The terms are limits. `applyTerms` closes the lines and stretches they chose, lowers file access if they asked for stewards only, and extends any closing date. It never opens anything. `submitItem` and `approveItem` refuse an interview that the narrator has not approved.

Transcript lines live in `cue`, each with times and a `restricted` flag. A narrator's private stretches are kept as time ranges, so they stay private even when stewards replace the transcript. `access_copy` holds the public copy of a recording. When a file has private lines and no copy, `chooseFile` gives non-stewards nothing.

## Places and maps

`place` keeps exact coordinates and a precision: exact, approximate or hidden. `shownPoint` turns them into what a visitor may know. Maps are SVG, drawn in the page from those points with no tiles, and approximate areas are shaded only where they fit the map's scale. Tours are ordered `tour_stop` rows, and a stop at a place the reader may not see drops out. Markers are short codes that redirect to their target through the same access rules, and nothing about a scan is stored.

## Standards

- **Dublin Core:** item fields follow it, and OAI-PMH serves `oai_dc`.
- **RightsStatements.org:** the rights field uses their twelve statements, less the EU-only one.
- **OAI-PMH 2.0:** `/oai`, for aggregators such as state digital libraries and the Digital Public Library of America. Only fully public records appear. Withdrawn records are announced as deleted.
- **BagIt (RFC 8493):** the export format.
- **WebVTT and SRT:** transcripts in, captions out.
- **PDF/A:** recommended before upload, using OCRmyPDF, which also adds a text layer to scans.
- **NDSA Levels of Digital Preservation:** the Safekeeping page aims at Level 2: three copies, one in a separate location, with fixity checks.

## Search

`search` is an FTS5 table with one row per item record, one per page of text, and one per minute or so of an interview's open transcript lines. Each row carries a scope: record rows obey record access, and page and transcript rows obey file access. Private transcript lines are never indexed, and a narrator can keep their words out of search altogether. The query checks both, so a snippet the viewer may not read is never built. Names are matched separately, using normalized spellings, edit distance, and American Soundex.

## Tests

```bash
npm run check      # types
npm test           # unit tests, including the rule agreement check
npm run test:e2e   # the real Workers runtime, with a software passkey
```

The end-to-end suite plants marked secrets in restricted items and fetches every public route as an anonymous visitor. Add new public routes to its list.
