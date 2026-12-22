# Threat model

## What we are protecting

Restricted records, private fields such as donors and values, private parts of interviews, the locations of graves, homes and sacred sites, the identity of people who deposit, narrate or ask for removal, and the integrity of the archive: that nothing is changed, lost or published without the people responsible knowing.

## Who we defend against

| Who | What they might try | What stops them |
|---|---|---|
| A visitor | Reading restricted items through pages, search, feeds, thumbnails or file addresses | One set of access rules (`access.ts`), applied in SQL for lists and in code for single items. Tests check the two agree across every combination, and that marked secrets appear on no public route |
| A visitor | Learning that a restricted item exists | Refusals are the same 404 as a missing page |
| A visitor | Reading a field that stewards keep private | Private fields are indexed under a scope of their own, `desk`, which public search never reads. Public pages, feeds and `catalog.csv` ask only for fields that visitors may see. If the collection asks for two stewards, showing a field that is already filled in needs the second one to agree |
| A visitor | Learning from a file where it was made | The server looks inside each picture, video, recording, PDF, Word file and ZIP for the place. A kind of file it cannot read counts as unsure. If it finds one, or cannot tell, only people who manage the item get the original. Everyone else gets a web copy without it, or nothing, unless a steward opens the original. On a published item, that goes back to review. A web copy that still carries a place is refused |
| A visitor | Reading a transcript that software wrote and nobody has checked | Unchecked drafts are left out of pages, captions, search, exhibits, feeds and other websites. Stewards and the narrator can read them |
| Someone with a deposit link | Reading anything, filling storage, or overwriting files | Links can only add private drafts, expire, and have a use limit. Uploads are capped and rate limited. Bytes that do not match their hash are refused |
| A contributor | Publishing, seeing others' drafts or private fields, or keeping access to work they handed over | They reach only their own drafts, only while they are drafts, and private fields are not shown to them. Once they send something for review, they lose access to it |
| A circle member | Reaching beyond their circle | Access is per item and per circle, for the record and for the files |
| A steward | Reaching into another collection, directly or by taking over an account | Every Desk action checks the collection the item belongs to. A steward can make a new sign-in link only for someone whose access is wholly inside their collection, and never for the owner. The link stops working if that person has been given more access since |
| The owner | Reading restricted material quietly | Ownership grants no access. An owner setting up a collection for others can leave it, and then has no way in. Owners who are stewards appear in the team list and the history |
| An owner who has handed over | Keeping a way back in | Ownership moves in one step, with a fresh passkey touch, and gives nobody a view of a collection. Unused invitations the old owner made for collections they do not steward stop working. So do sign-in links that other people hold for the new owner |
| Anyone knowing a file's hash | Claiming the file, a known attack on stores that keep files by hash, or testing whether a file is here | A hash alone does nothing. Attaching a file needs proof that this person sent those bytes, and R2 checks every byte against the hash, for large files too. Upload responses do not change when a file already exists |
| A hostile upload | Running as a page on this site | Files are served with a sandbox policy, `nosniff`, and download rather than display for anything but known-safe types. SVG and HTML always download. The archive's logo has to be a PNG, JPEG or WebP, judged by its first bytes. The browser redraws an SVG logo as a PNG before sending it, and the server refuses SVG |
| Another website | Acting as a signed-in steward | Same-site cookies, and origin checks on every state-changing request |
| Another website | Showing more than the public may see, or showing a collection without permission | Other websites are answered as an anonymous visitor, whoever is signed in. Each collection lists the websites that may show it, and the list starts empty. A page that is private, missing, or asked for by a website not on the list gets the same 404 |
| A thief with a laptop or a stolen session | Destroying records, taking a full copy, or adding themselves | Deleting an item for good, making an export key, adding a passkey, inviting a steward, making a sign-in link, removing a field that is filled in, undoing an import, downloading the stewards' spreadsheet, and handing over the archive all need a fresh passkey touch. Some smaller things do not, and they are listed below |
| Someone who finds or steals the safe key sheet | Taking over | The key opens nothing at once. Whoever uses it waits three days, every steward sees it in the Desk, and any one of them can refuse it. It works once, it is stored only as a hash, and it ends when the steward who made it leaves |
| Someone with a doctored copy | Slipping things past the stewards when a copy is brought in | Each file has to match its fingerprint. What comes back is held as drafts until the end, and each item goes through the same access rules as before. Only the owner can bring in a copy, with a fresh passkey touch |
| Whoever gets into the database | Using the key for the second company's storage | It is stored encrypted, under a key made from the setup key, which is not in the database. Pages never show it again |
| A removed steward | Coming back | Removing someone cancels their unused invitations, export keys and deposit links |
| A visitor | Hearing the private parts of an interview, or reading its private lines | Private lines are never indexed, captioned or sent to the page. With private lines and no public copy, the recording is not served to anyone but stewards. The public copy is a separate file with those parts silenced |
| A visitor | Finding a grave or a home | Places start hidden. Approximate ones are rounded on the server before they reach any page or data file. There are no map tiles, so no third party sees which place was viewed |
| Someone with a narrator's link | Reading or changing other interviews | A review link reaches one interview. Its token is random, stored only as a hash, rate limited, never sent as a referrer and never cached. It can narrow what stewards may do, or withdraw, and nothing else |
| A steward | Making a new narrator link to approve as the narrator | Replacing a link takes a fresh passkey and is recorded. Once a narrator has approved, choices made through a replaced link can only narrow what they allowed. The history records which steward made the link each narrator action came through |
| A steward | Changing something while it waits for review, then approving it alone | Whoever changes something waiting for review becomes the one who sent it, so a different steward has to approve |
| A steward | Overriding a narrator | The narrator's terms are limits in code. Stewards cannot open a line the narrator closed, set access wider than the narrator allowed, shorten their closing date, publish before they approve, or restore an interview they withdrew |
| A steward | Sending a narrator's voice to software without asking | Drafting is off until a steward turns it on for the collection, which is recorded. Each interview also needs the narrator's yes, and a deposited recording needs the depositor's. A no given on the narrator's own page cannot be changed by a steward. The server refuses sound from private stretches |
| Someone scanning a marker | Reaching what a marker should no longer open | Markers redirect through the same access rules on every scan. A retired marker, or one whose target is withdrawn, explains itself and reveals nothing |
| A database insider | Editing history | Each entry is sealed with a hash of the one before. Triggers refuse edits, and edits made around them are detected |

## Sign-in

Passkeys only. There are no passwords to steal or reuse, and nothing to phish, because a passkey works only on the site it was made for. Session tokens, invitations, receipts, export keys and narrator links are random and stored only as hashes. Sessions, invitations and export keys expire. Receipts and narrator links do not, on purpose, so that a depositor or narrator can withdraw years later.

## What we cannot defend against

- **Your Cloudflare account.** Whoever controls it can read everything. The history would show database edits, but not reads. Protect that account above all else.
- **Cloudflare itself.** Files are encrypted at rest by Cloudflare, not by Storywell. If you turn on draft transcripts, the sound goes to Cloudflare's speech recognition, Workers AI, in your own account. Cloudflare says it does not keep the sound or train AI with it. We cannot check that. If your material cannot be held by a US company or be subject to a legal demand served on one, do not put it online. Use "Not online" and keep it elsewhere.
- **The computer in your office, or your own server.** If you run Storywell yourself, whoever can open its data folder can read everything, as with the Cloudflare account. Encrypt the disk, install updates, and keep the machine where only trusted people reach it. If the storage for your nightly copy is on your own network and answers without https, others on that network could read the copy as it goes by.
- **Copies.** A full copy holds private material, and Storywell cannot protect it once it has been made. The same goes for the storage at a second company: whoever holds that account can read it. Contact details are left out of both.
- **Stewards.** A steward can see everything in their collection, and can export it. A steward can also make a sign-in link for a fellow steward of that collection and act as them, which would defeat the two-person rule. It leaves a record in the history, and it is why you should choose stewards as you would choose someone to hold the keys.
- **A steward who records a yes the narrator did not give.** When a narrator answers about software in person, a steward writes the answer down. The history shows who wrote it and what they noted.
- **A stolen steward session.** Without a passkey touch, it can read the collection, and take down and delete an exhibit. Taking down and deleting are written in the history. Reading is not. Sign out on shared computers.
- **The stewards' spreadsheet.** It holds drafts and private fields. Only stewards can download it, and each download is written in the history. Once it is on a computer, Storywell cannot protect it.
- **Whoever sets the archive up for you.** Someone who claims an archive for others makes the first steward's invitation, and could open it themselves. The history records who joined. Look at the team list under People when you arrive.
- **Public text outside items.** A single steward can change a collection's title, summary and statement, and the owner can change the archive's name and tagline, without review. These changes are recorded.
- **A narrator's link in the wrong hands.** Whoever holds it can act as the narrator. Send it the way you would send a house key, and make a new one if it is lost: a new link replaces the old.
- **Approximate places near a rounding edge.** Rounding hides the spot within about a kilometer. Someone who knows the area well may still narrow it down. Use "not on maps" for anything that must not be found.
- **People who already have a copy.** Withdrawing stops the archive showing something. It cannot recall a download, or a page saved by a crawler or an aggregator. Libraries that collect records through `/oai` are told when one is gone. To do that, the table `harvested` keeps the number of each collected record, even after the record is deleted, and never its title. What a library does with its copy is outside our control.
- **Programs that claim to be an allowed website.** Browsers enforce the list of websites. A program can claim to be any of them, and gets only public material.
- **Places Storywell cannot see.** It does not look for photographs inside rich text files or saved web pages, and a ZIP is held back only if a place is found in it. Locked PDFs that contain photographs, and PDFs over 512 MB, are held back without being read. It cannot tell when a street sign or a house number is in the picture.
- **Damage between two checks.** Every file is checked against its fingerprint on arrival, and the daily job reads up to 50 files or 6 GB again, oldest check first. In a large archive it takes weeks to come round to the same file, so damage can go unseen for that long. The nightly second copy and the copies on drives are what you put back.
- **Search engines and AI crawlers that ignore `robots.txt`.** Only access rules stop them.
- **Traffic analysis.** Cloudflare can see which pages are requested, as any host can.
- **Rate limits are approximate.** Cloudflare's limiter slows abuse but does not stop it exactly, so nothing relies on it. Tokens are too long to guess. Choose a long setup key, and claim your archive right after installing.

## Reducing what exists

The best protection is not holding the data. Storywell keeps no visitor logs, stores contact details only until they are needed no more, and leaves them out of exports. Think hard before putting burial locations, addresses of living people, or medical details online at any access level.
