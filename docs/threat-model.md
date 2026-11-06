# Threat model

## What we are protecting

Restricted records, private parts of interviews, the locations of graves, homes and sacred sites, the identity of people who deposit, narrate or ask for removal, and the integrity of the archive: that nothing is changed, lost or published without the people responsible knowing.

## Who we defend against

| Who | What they might try | What stops them |
|---|---|---|
| A visitor | Reading restricted items through pages, search, feeds, thumbnails or file addresses | One set of access rules (`access.ts`), applied in SQL for lists and in code for single items. Tests check the two agree across every combination, and that marked secrets appear on no public route |
| A visitor | Learning that a restricted item exists | Refusals are the same 404 as a missing page |
| Someone with a deposit link | Reading anything, filling storage, or overwriting files | Links can only add private drafts, expire, and have a use limit. Uploads are capped and rate limited. Bytes that do not match their hash are refused |
| A contributor | Publishing, seeing others' drafts, or keeping access to work they handed over | They reach only their own drafts, only while they are drafts. Once they send something for review, they lose access to it |
| A circle member | Reaching beyond their circle | Access is per item and per circle, for the record and for the files |
| A steward | Reaching into another collection, directly or by taking over an account | Every Desk action checks the collection the item belongs to. A steward can make a new sign-in link only for someone whose access is wholly inside their collection, and never for the owner |
| The owner | Reading restricted material quietly | Ownership grants no access. An owner setting up a collection for others can leave it, and then has no way in. Owners who are stewards appear in the team list and the history |
| Anyone knowing a file's hash | Claiming the file, a known attack on stores that keep files by hash, or testing whether a file is here | A hash alone does nothing. Attaching a file needs proof that this person sent those bytes, and R2 checks every byte against the hash, for large files too. Upload responses do not change when a file already exists |
| A hostile upload | Running as a page on this site | Files are served with a sandbox policy, `nosniff`, and download rather than display for anything but known-safe types. SVG and HTML always download |
| Another website | Acting as a signed-in steward | Same-site cookies, and origin checks on every state-changing request |
| A thief with a laptop or a stolen session | Destroying records, taking a full copy, or adding themselves | Deletion, export, new passkeys, new stewards and sign-in links all need a fresh passkey touch |
| A removed steward | Coming back | Removing someone cancels their unused invitations, export keys and deposit links |
| A visitor | Hearing the private parts of an interview, or reading its private lines | Private lines are never indexed, captioned or sent to the page. With private lines and no public copy, the recording is not served to anyone but stewards. The public copy is a separate file with those parts silenced |
| A visitor | Finding a grave or a home | Places start hidden. Approximate ones are rounded on the server before they reach any page or data file. There are no map tiles, so no third party sees which place was viewed |
| Someone with a narrator's link | Reading or changing other interviews | A review link reaches one interview. Its token is random, stored only as a hash, rate limited, never sent as a referrer and never cached. It can narrow what stewards may do, or withdraw, and nothing else |
| A steward | Making a new narrator link to approve as the narrator | Replacing a link takes a fresh passkey and is recorded. Once a narrator has approved, choices made through a replaced link can only narrow what they allowed. The history records which steward made the link each narrator action came through |
| A steward | Changing something while it waits for review, then approving it alone | Whoever changes something waiting for review becomes the one who sent it, so a different steward has to approve |
| A steward | Overriding a narrator | The narrator's terms are limits in code. Stewards cannot open a line the narrator closed, set access wider than the narrator allowed, shorten their closing date, publish before they approve, or restore an interview they withdrew |
| Someone scanning a marker | Reaching what a marker should no longer open | Markers redirect through the same access rules on every scan. A retired marker, or one whose target is withdrawn, explains itself and reveals nothing |
| A database insider | Editing history | Each entry is sealed with a hash of the one before. Triggers refuse edits, and edits made around them are detected |

## Sign-in

Passkeys only. There are no passwords to steal or reuse, and nothing to phish, because a passkey works only on the site it was made for. Session tokens, invitations, receipts, export keys and narrator links are random and stored only as hashes. Sessions, invitations and export keys expire. Receipts and narrator links do not, on purpose, so that a depositor or narrator can withdraw years later.

## What we cannot defend against

- **Your Cloudflare account.** Whoever controls it can read everything. The history would show database edits, but not reads. Protect that account above all else.
- **Cloudflare itself.** Files are encrypted at rest by Cloudflare, not by Storywell. If your material cannot be held by a US company or be subject to a legal demand served on one, do not put it online. Use "Not online" and keep it elsewhere.
- **Stewards.** A steward can see everything in their collection, and can export it. A steward can also make a sign-in link for a fellow steward of that collection and act as them, which would defeat the two-person rule. It leaves a record in the history, and it is why you should choose stewards as you would choose someone to hold the keys.
- **Public text outside items.** A single steward can change a collection's title, summary and statement, and the owner can change the archive's name and tagline, without review. These changes are recorded.
- **A narrator's link in the wrong hands.** Whoever holds it can act as the narrator. Send it the way you would send a house key, and make a new one if it is lost: a new link replaces the old.
- **Approximate places near a rounding edge.** Rounding hides the spot within about a kilometer. Someone who knows the area well may still narrow it down. Use "not on maps" for anything that must not be found.
- **People who already have a copy.** Withdrawing stops the archive showing something. It cannot recall a download, or a page saved by a crawler or an aggregator.
- **Very large files.** Every file is checked against its hash on arrival, but the daily job re-reads only files up to 256 MB. Larger ones are checked by size.
- **Search engines and AI crawlers that ignore `robots.txt`.** Only access rules stop them.
- **Traffic analysis.** Cloudflare can see which pages are requested, as any host can.
- **Rate limits are approximate.** Cloudflare's limiter slows abuse but does not stop it exactly, so nothing relies on it. Tokens are too long to guess. Choose a long setup key, and claim your archive right after installing.

## Reducing what exists

The best protection is not holding the data. Storywell keeps no visitor logs, stores contact details only until they are needed no more, and leaves them out of exports. Think hard before putting burial locations, addresses of living people, or medical details online at any access level.
