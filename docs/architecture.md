# Architecture

## The idea

The records matter. The software should be easy to replace. So Storywell keeps files by fingerprint in plain object storage, keeps the catalogue in plain SQL tables, and can write all of it out in a format libraries already use.

```
Browser
  │  reads PDFs, fingerprints files, makes thumbnails
  ▼
Cloudflare Worker (SvelteKit)
  │  hooks.server.ts   signs people in, sets security headers
  │  access.ts         every access decision
  ├─ D1   catalogue, search index, history
  └─ R2   files, private, named by SHA-256
Daily job: checks stored files, deletes expired contact details
```

## Layout

| Path | What is there |
|---|---|
| `migrations/` | The schema. The app applies new files itself |
| `src/lib/server/access.ts` | The access rules. Read this first |
| `src/lib/server/` | Items, search, files, audit, auth, export |
| `src/lib/shared/` | Code used on both sides: dates, names, vocabularies |
| `src/lib/client/` | Browser-only work: passkeys, reading and uploading files |
| `src/routes/` | Public pages, `/desk` for stewards, `/oai`, `/api/export` |
| `bin/storywell.mjs` | The export and verify tool. It has no dependencies |
| `worker/index.ts` | Wraps the app to add the daily job |
| `tests/` | Unit tests, and end-to-end tests on the real runtime |

## Rules for changing the code

1. **All access decisions go in `access.ts`.** A route that needs a rule calls it. A new rule gets both a function and a SQL form, and the test that compares them.
2. **Refusals look like 404s.** Never tell a visitor that something exists and is hidden.
3. **Anything that lists items goes through `recordClause`, and anything that shows file content goes through `fileClause`.** Page text is file content, and so are thumbnails and quotes.
4. **Add to the history** whenever something changes what people can see, or removes something.
5. **Never render stored text as HTML.**
6. **Add a dependency only if you must.**

## Standards

- **Dublin Core:** item fields follow it, and OAI-PMH serves `oai_dc`.
- **RightsStatements.org:** the rights field uses their twelve statements, less the EU-only one.
- **OAI-PMH 2.0:** `/oai`, for aggregators such as state digital libraries and the Digital Public Library of America. Only fully public records appear. Withdrawn records are announced as deleted.
- **BagIt (RFC 8493):** the export format.
- **PDF/A:** recommended before upload, using OCRmyPDF, which also adds a text layer to scans.
- **NDSA Levels of Digital Preservation:** the Safekeeping page aims at Level 2: three copies, one in a separate location, with fixity checks.

## Search

`search` is an FTS5 table with one row per item record and one per page of text. Each row carries a scope: record rows obey record access, and page rows obey file access. The query checks both, so a snippet the viewer may not read is never built. Names are matched separately, using normalized spellings, edit distance, and American Soundex.

## Tests

```bash
npm run check      # types
npm test           # unit tests, including the rule agreement check
npm run test:e2e   # the real Workers runtime, with a software passkey
```

The end-to-end suite plants marked secrets in restricted items and fetches every public route as an anonymous visitor. Add new public routes to its list.
