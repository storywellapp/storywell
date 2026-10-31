# Threat model

## What we are protecting

Restricted records, the identity of people who deposit or ask for removal, and the integrity of the archive: that nothing is changed, lost or published without the people responsible knowing.

## Who we defend against

| Who | What they might try | What stops them |
|---|---|---|
| A visitor | Reading restricted items through pages, search, feeds, thumbnails or file addresses | One set of access rules (`access.ts`), applied in SQL for lists and in code for single items. Tests check the two agree across every combination, and that marked secrets appear on no public route |
| A visitor | Learning that a restricted item exists | Refusals are the same 404 as a missing page |
| Someone with a deposit link | Reading anything, filling storage, or overwriting files | Links can only add private drafts, expire, and have a use limit. Uploads are capped and rate limited. Bytes that do not match their hash are refused |
| A contributor | Publishing, seeing others' drafts, or changing work after handing it over | They reach only their own drafts, only while they are drafts |
| A circle member | Reaching beyond their circle | Access is per item and per circle, for the record and for the files |
| A steward | Reaching into another collection | Every Desk action checks the collection the item belongs to, not one sent by the browser |
| The owner | Reading restricted material quietly | Ownership grants no access. Becoming a steward is recorded in the history |
| Anyone knowing a file's hash | Claiming the file, a known attack on stores that keep files by hash | A hash alone does nothing. Attaching a file needs proof that this person uploaded those bytes, and R2 checks the bytes |
| A hostile upload | Running as a page on this site | Files are served with a sandbox policy, `nosniff`, and download rather than display for anything but known-safe types. SVG and HTML always download |
| Another website | Acting as a signed-in steward | Same-site cookies, and origin checks on every state-changing request |
| A thief with a laptop or a stolen session | Destroying records or taking a full copy | Deletion and export need a fresh passkey touch |
| A database insider | Editing history | Each entry is sealed with a hash of the one before. Triggers refuse edits, and edits made around them are detected |

## Sign-in

Passkeys only. There are no passwords to steal or reuse, and nothing to phish, because a passkey works only on the site it was made for. Session tokens, invitations, receipts and export keys are random, stored only as hashes, and expire.

## What we cannot defend against

- **Your Cloudflare account.** Whoever controls it can read everything. The history would show database edits, but not reads. Protect that account above all else.
- **Cloudflare itself.** Files are encrypted at rest by Cloudflare, not by Storywell. If your material cannot be held by a US company or be subject to a legal demand served on one, do not put it online. Use "Not online" and keep it elsewhere.
- **Stewards.** A steward can see everything in their collection, and can export it. Choose stewards as you would choose someone to hold the keys.
- **People who already have a copy.** Withdrawing stops the archive showing something. It cannot recall a download, or a page saved by a crawler or an aggregator.
- **Very large files.** Files over 256 MB are checked by size only in the daily job, and multipart uploads over 90 MB cannot be verified against their hash at the moment of upload.
- **Search engines and AI crawlers that ignore `robots.txt`.** Only access rules stop them.
- **Traffic analysis.** Cloudflare can see which pages are requested, as any host can.
- **Rate limits are approximate.** Cloudflare's limiter slows abuse but does not stop it exactly, so nothing relies on it. Tokens are too long to guess. Choose a long setup key, and claim your archive right after installing.

## Reducing what exists

The best protection is not holding the data. Storywell keeps no visitor logs, stores contact details only until they are needed no more, and leaves them out of exports. Think hard before putting burial locations, addresses of living people, or medical details online at any access level.
