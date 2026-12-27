# How it works

Storywell is for a community that holds records about itself and wants to keep them safe, make them findable, and decide together what is shown. This page follows the things an archive holds through their whole lives, and explains why each step is there.

## Who is involved

- **Stewards** look after a collection. They decide what is published, who can see it, and what comes down. A collection should have at least two. Someone keeping their own work or a family's papers can choose to publish alone.
- **Contributors** can add drafts for stewards to review, and nothing else.
- **Circles** are named groups, such as the descendants of one family, who can see material the public cannot.
- **Depositors** give work to the archive through a link, with no account.
- **Narrators** tell their stories in interviews, and keep a say over them through a private link.
- **Visitors** read, search, listen and walk, with no account and no trace.
- **The owner** runs the installation. Running it grants no view of anything. An owner who wants to see inside a collection has to be made one of its stewards, and that is recorded.

Each collection says on its public About page who its stewards answer to, what it collects, what it declines, and how it decides. Storywell asks for this among the first steps, because the software can enforce rules but cannot make them.

## The life of an item

**1. It arrives.** A steward drops in a file, a depositor sends one through a link, or a spreadsheet brings in a whole catalog with its scans. Several scans can be the pages of one item. The browser reads any text in a PDF and works out the file's SHA-256 fingerprint before anything is sent. Storage refuses the upload unless the bytes match the fingerprint. From then on the fingerprint is the file's name, so a copy can always be checked against the original.

Large pictures get a smaller web copy for visitors. If a photograph carries the place where it was taken, or a street or an address that somebody typed into it, visitors get only the web copy, which does not carry it, unless a steward opens the original. Videos, recordings, PDFs and other files that say where they were made stay with the stewards until one of them opens the file. So does any file Storywell cannot read.

**2. It is a private draft.** Only stewards, and the contributor who added it, can see that it exists. It does not appear in search, feeds or the sitemap. An import can be undone, which removes the drafts nobody has worked on since.

**3. It is described.** A title in respectful words, and the original wording kept separately as "title as found". A date as the record gives it, such as "about 1890" or "1890s", which Storywell can still sort. Who made it, where it came from, the rights. A note before viewing, if it shows violence, racist language or the dead. Names in it are linked to people, written exactly as they appear, with a mark when the reading is uncertain. The collection's own number and the series it is part of. Any fields the collection has added for itself, each private unless the stewards decide to show it.

The words in a scan can be typed out, or read by software in the steward's own browser. Software reads English print that way. What it reads is marked as possibly wrong until a steward has checked it. If a steward turns it on, software can also draft a reading of handwriting, describe a picture, and suggest names and dates. Visitors do not see those drafts until a steward has checked them.

**4. Who can see it is chosen, twice.** Who can find the record, and who can open the files: anyone, chosen circles, or stewards only. The files can also be "not online", for things the archive may describe but not copy. Files can never be more open than their record. They can also be closed until a date, so that an interview opens after the people in it have died. What a depositor or a narrator agreed to sets a ceiling here, and Storywell will not let a steward go above it.

**5. Four questions.** Before it is sent for publishing, a steward answers four questions. Rights: do we know who holds them, and is showing this allowed? People: is any living person exposed without their consent? Harm: could this reveal a grave, a home, or anything else that brings harm? Accuracy: does the description say only what the record supports? A steward who cannot answer yes to all four leaves it as a draft and talks to someone.

**6. A second steward approves.** The person who sent it cannot approve it. One person's judgment does not decide alone what the public sees. A group of items can be sent and approved together. The same rule holds, and each item gets its own line in the history. Interviews are always approved one at a time. A collection with one steward can turn the second approval off, and that is recorded.

**7. It is published.** It appears to the people its access allows, in search down to the passage and page, in the catalog feeds that libraries harvest, and in the exhibits, stories and tours that include it. If the stewards allow it, it can also appear on other websites.

**8. It gathers voices.** Visitors can add what they know, and stewards publish accounts beside the catalog description: a granddaughter's memory next to a historian's reading. Findings, the claims the archive makes, cite it as evidence, with a stated certainty.

**9. It is corrected.** Visitors can suggest corrections. Any change to something published, or any widening of who can see it, sends it back for a second steward. Narrowing who can see it takes effect at once.

**10. It can be withdrawn at once.** If someone asks for it to come down, one steward can hide it immediately, from pages, search, exhibits, stories and tours. It is gone from other websites the next time anyone opens the page there. Protecting someone never waits for a second opinion. Nothing is lost, and the stewards can then decide with care. Visitors who knew it see a short note in its place, never its title.

**11. It can be deleted for good.** That takes a second steward and a fresh touch of a passkey. The history keeps only its number and fingerprints.

**12. It is kept safe.** Every day Storywell re-reads a batch of stored files, in turn, and compares them with their fingerprints. The Safekeeping page counts copies and asks for three, one of them far away. Any steward can export the whole collection in the BagIt format libraries use, and check it later with no connection to Storywell.

Every one of these steps is written to a history that cannot be edited. Each entry carries a hash of the one before, so a change anywhere breaks the chain and shows.

## The life of an interview

**Before recording.** The Desk walks the interviewer through what to tell the narrator: why they are recording, who will hear it, that nothing is shared before they review it, that they can stop or skip any question, and that they can take back part or all of it later. These follow the Oral History Association's principles.

**Consent.** The interviewer records how the narrator agreed: on the recording itself, which is the safest way; on a signed form, which only stewards can open; or through the review link later.

**Recording.** In the browser, with a live level meter and a choice of microphone, or uploaded from a recorder or phone. While recording, every few seconds of sound are kept on the device, so if the tab closes or the battery dies, the interview can be recovered. Nothing leaves the device until the steward saves.

**Transcript.** Stewards type a transcript beside the recording, or bring one made elsewhere, as WebVTT, SRT, or lines like `[0:42] Name: words`. Software can also write a first draft. That is off until a steward turns it on, and it needs the narrator's yes for each interview. The sound goes to speech recognition in the archive's own Cloudflare account, and private stretches are not sent. Visitors cannot read a draft until a steward has checked it against the recording. The narrator can, and it is marked as not checked. Each line can be marked private. Private lines are left out of search, captions and the public transcript. Visitors see a quiet gap where they were.

**The narrator's review.** The narrator gets a private link. With it they can listen to everything, read every line, and then approve, ask for changes, or withdraw. If they approve, they choose who may listen, whether the words can be searched, whether it stays closed until a year, and which lines stay private. Their choices are limits that stewards cannot widen. An interview cannot be published until the narrator approves, or until a steward records how the narrator reviewed it some other way. The link keeps working, so the narrator can come back and change their mind.

**A public copy.** When some lines are private, visitors cannot hear the recording at all until stewards upload a copy with those parts replaced by silence. Stewards keep hearing the original. Because the copy is the same length, the transcript's times still line up.

**Listening.** Visitors hear the recording with the transcript beside it. The line being spoken is highlighted and followed, any line can be played from, and any moment can be linked to. A search hit inside an interview opens it at that moment.

## The life of an exhibit

An exhibit is a set of rooms on one page. Each room holds pictures, recordings, quotes, places, dates and the stewards' own words, in the order they choose.

**It is arranged.** A steward starts from one of three shapes or an empty room, and picks items from the collection. The Desk says which of them visitors will not see in full. A preview shows it as a visitor would see it.

**It is reviewed.** It goes through the same four questions and the same two stewards as an item. Changing a published exhibit hides it until a second steward approves the change.

**It is shown.** An exhibit never opens an item further than the item itself allows. An item a reader may not see is left out for them, with its caption. Withdrawing an item removes it from every exhibit at once.

**It appears elsewhere.** An exhibit can stand on a page of the organization's own website, where it takes on the typeface, text size and color of the page around it. It always comes from the archive, so a change or a withdrawal shows there the next time the page is opened. The stewards list the websites that may do this, and the list starts empty. Walking tours, stories, places and single items can be shown the same way.

**It is kept.** The full export saves each exhibit as data and as a page that any browser can open.

## The life of a gathering

A gathering is something a group does together now: a meeting, a class, a study session, an action, a work day. Its page is made while the work goes on, and the group uses it before anybody else does.

**1. A steward makes a page for it,** with the day, the place and one sentence. It is a private draft.

**2. The people who were there add to it.** A link, or a code on a sheet of paper by the door, opens a page on their phone. They can send photographs, video, a voice message, or a few words in answer to five questions: what did you learn, what do you hope, what do you still want to know, what should happen next, and what is working. No account and no name are needed. The page takes places and names out of the files before anything leaves the phone.

**3. They decide how far it may go:** the stewards, the group, or anyone. That is a limit. A steward can share less than that and never more. Each person gets a private page where they can see what they sent and take it back.

**4. A steward reads it.** Pictures and recordings become items of the archive, with everything an item has. The words become notes. "Do not keep" deletes them for good.

**5. Each note has its own readers.** What was learned may be for everyone. A plan or a next step starts out for the group alone. Who does it, and by when, are never shown to anyone outside the group.

**6. The group uses it.** Everything learned, asked and planned across all gatherings can be read together, by topic. A question gets its answer later, and a step gets what came of it.

**7. Another organization can be let in,** with a link that shows one group's things to people without an account, and that ends on a day.

**8. Some of it becomes public,** if and when the group wants. A second steward looks first. A gathering can be locked until a day, for work that should not be public yet.

**9. It becomes history.** Nothing has to be moved. The page, its pictures and its voices are already in the archive.

## Things that belong to somebody else

For anything that is not yours, the archive keeps the reason it may be here. With a permission, it keeps whose it is, what they agreed to and until when, and it follows those terms by itself: a small copy only, no other websites, closed again when the time is over. Without the right to show something, it can keep a record that points to the place that has it. [Material you do not own](material-you-do-not-own.md) goes through each case.

In the other direction, each item says what others may do with it, how to cite it, and how to ask. A steward's answer is kept, with its conditions, and where the thing was used.

## The life of a place

A place is a site that matters to the collection: a house, a mill, a church, a grave. Each one is shown at a precision the stewards choose.

- **Exact**, for public sites.
- **Approximate**, rounded to about a kilometer, when the area matters but the spot should not be visited.
- **Not on maps**, the default, for graves, burial grounds, sacred sites and private homes. The page still tells the place's story, with no location at all.

The rounding happens on the server, so the exact point never reaches a visitor's browser. Showing a place more precisely or to more people goes back to a second steward, like any other widening.

Maps are drawn in the page from the places' own coordinates. There are no map tiles from another company, so nobody outside the archive learns who looked at which grave or which house. A steward can put a real map underneath, with streets, buildings and water. The archive then copies the part around its public places from a free map of the world, once, and keeps it. Hidden places are never part of what is asked for. An old map from the archive can lie on top of today's streets, with a slider between the two.

**Walking tours** put places in order, with something to read at each stop, and, if the stewards add them, a voice, an old view beside today's, a picture to look around in, directions and sources. A visitor can walk it or take it from home. The whole tour loads at the start and stays on the visitor's phone for a day, so it opens again where there is no signal. When a tour is taken down, the copy on a phone goes the next time that phone has a signal, and after a day in any case. Each stop opens by itself when a walker gets there. A note for walkers covers the ground, access, and how to behave at a cemetery or on private land. A visitor's location is used only on their phone. Storywell never receives it.

**Markers** give a sign or plaque a QR code that opens a place, a tour, a story, an exhibit or an item. The code's address never changes. If what it opens is withdrawn, the code still works and says so plainly. Scans are not counted or recorded.

## Stories

A story is a page that leads a reader through the collection, built from blocks: headings and text in the steward's own words, items with captions, quotes from documents and interviews (with a link to hear them), and places. A story shows each reader only what that reader may see. If an item in it is restricted or withdrawn, that block simply drops out for readers who cannot see it, and the rest still reads. Stories go through the same two-steward review as items.

## How much it guides you

Storywell is built for people who are not archivists, so it carries a good deal of the process for them.

- **A question at the start.** Storywell asks what you are keeping: a community's records, a museum collection, oral histories, your own work, or a family's papers. The answer sets the advice, the examples and the parts that are switched on. All of it can be changed later.
- **First steps.** A new collection shows a short list on the Queue. For a community it begins with who the stewards answer to. For a museum it includes bringing in the catalog. Each step checks itself.
- **A guide in the Desk.** Plain-language instructions for everything stewards do, linked from most pages.
- **Questions at the moments that matter.** The four questions before publishing. A harm question before a place is shown. What to tell a narrator before recording.
- **Rules that hold.** Two people to publish, unless a collection has chosen one. One to protect. Depositors' and narrators' limits enforced. Living people never public. Places hidden by default. These are in the code, so they do not depend on anyone remembering them.

What it cannot do is decide for you. It does not know whether a family wants a photograph shown, or whether a reading of a census line is right. The charter, the second steward, and the people the archive answers to are where those decisions belong.

## Why one product, and not several

Interviews, gatherings, exhibits, stories, places and markers live in the same archive as the documents because they share everything that matters: the same access rules, the same two-steward review, the same withdrawal that reaches everywhere at once, the same history, and the same export. A separate tour app would have to copy those rules, and a copy is where rules drift. A collection can turn off the parts it does not need in Settings, and nothing in them is deleted.

## What Storywell is not

- **A preservation system.** It checks fixity and makes exports, and it is a good first copy. A large institution keeping material for centuries should also use dedicated preservation tools and storage.
- **A tool for Indigenous cultural protocols.** Mukurtu was built with and for those communities, with Traditional Knowledge Labels. Use it when that is what you need.
- **A legal service.** The deposit agreement, the consent steps and the notes about copyright are starting points. They are not legal advice.
- **A secret channel.** It keeps things from visitors, and not from a court. For planning that must not be written down, do not write it down here.
