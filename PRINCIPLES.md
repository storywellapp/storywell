# Principles

These are promises, so each one says how the software keeps it. If you find a place where the code breaks one, that is a bug. Please report it.

They draw on the [CARE Principles for Indigenous Data Governance](https://www.gida-global.org/careprinciples), the [Community Archives Toolkit](https://community-archives.gitbook.io/toolkit), the [Anti-Racist Description Resources](https://www2.archivists.org/standards/archives-for-black-lives-in-philadelphia-a4blip-anti-racist-description-resources) from Archives for Black Lives in Philadelphia, and the [NDSA Levels of Digital Preservation](https://ndsa.org/publications/levels-of-digital-preservation/).

## 1. Your community makes the decisions

The people closest to these records decide how they are kept and shown. Each collection has its own stewards, and stewards answer to their community.

**In the code:** owning the installation grants no access. An owner who wants to see restricted material must be made a steward, and that is recorded. Stewards of one collection cannot see into another. The owner can hand the installation to someone else, and that is recorded too. See `src/lib/server/access.ts`. Each collection's About page says who its stewards answer to, what it collects and declines, and how it decides, and the Desk asks for these first.

## 2. Everything starts private

A mistake in an archive can hurt people, so everything starts hidden.

**In the code:** new items, exhibits, stories, places and tours are drafts visible to stewards only. Everything brought in from a spreadsheet arrives as a draft. A field an organization adds for itself is private until a steward chooses to show it. New places are kept off maps until a steward chooses otherwise, and approximate places are rounded on the server, so the exact point never reaches a visitor. Files sit in a private bucket with no public address. Every byte leaves through one function that checks access. If a check cannot pass, the answer looks the same as a page that does not exist.

## 3. People who give material set the terms

People who give material say how it may be used. They can change their minds.

**In the code:** a deposit records which version of the agreement was accepted and a fingerprint of its text. Stewards cannot set access beyond what the depositor agreed to. If someone says no to text search, their text is not stored. A private receipt link lets them withdraw at any time, with no account and nobody's permission.

An interview records how the narrator agreed, and cannot be published until the narrator approves it through their own private link. There they choose who may listen, whether their words can be searched, how long it stays closed, and which lines stay private. Stewards cannot widen any of these or reopen a line the narrator closed. With a private line and no copy that silences it, visitors cannot hear the recording at all. A quote drawn from an interview disappears from exhibits and stories if the narrator makes those words private. The narrator can withdraw it from the same link, at once, and stewards cannot restore it.

## 4. Two stewards to publish, one to take down

One person's judgment should not decide what the public sees. Protecting someone should happen right away, so hiding takes only one.

**In the code:** the person who sends an item, exhibit, story, place or tour for review cannot approve it. Showing a published one to more people, more precisely, or with new words sends it back to review. So does opening a private line of a transcript, or giving visitors a new copy of a recording. Withdrawing takes one steward and takes effect at once, including on any other website that shows the item. Deleting for good takes a second steward and a fresh passkey. A collection with one steward can turn this off, and the change is recorded.

## 5. Claims come with their evidence

An archive makes claims about real lives. Readers should be able to check them.

**In the code:** a finding must cite at least one source, and states its certainty: established, likely, uncertain or disputed. If a reader may not see a piece of evidence, the page still counts it. Name matches always say that a match is a lead and does not prove a family connection. Uncertain readings stay marked. Words that software read from a scan or heard in a recording are marked as unchecked, and a draft transcript stays hidden from visitors until a steward has checked it.

## 6. Respectful description

Records carry the language of their time. Description is a choice, and it can repair or repeat harm.

**In the code:** an item has a title in respectful terms and a separate "title as found", which keeps the original wording for accuracy. A note before viewing can warn about violence, racist language or images of the dead. Each collection can publish a statement on language.

## 7. Files are checked for damage

The records need to outlast any software that holds them.

**In the code:** every file is stored by its SHA-256 fingerprint, and the upload is refused if the bytes do not match. A daily job re-reads stored files and compares them. Text and catalog data stay in plain formats. The Safekeeping page counts copies and asks for three.

## 8. You can take everything with you

Stewards can take a full copy at any time, without asking anyone.

**In the code:** Safekeeping writes a complete copy to a folder or a drive, in the BagIt format, and the copy opens in any browser. The same copy can go to a second company every night. It can be checked with no connection to Storywell, and another Storywell can be made from it. `storywell export` and `storywell verify` do the same from a terminal. The public catalog is also available as CSV and through OAI-PMH.

## 9. No tracking

People may come to these records in grief, or in fear. Reading them should leave no trace.

**In the code:** there are no analytics, no third-party scripts, no fonts, images or map tiles from elsewhere, and a security policy that forbids them. Cloudflare adds a visitor counter to the pages of the domains it looks after, unless a page refuses it, and every page of Storywell does. Maps are drawn in the page from the archive's own data. On a walking tour, a visitor's location is used only on their phone and never sent. QR markers redirect without recording the scan. Visitors get no cookie, except one that remembers a language they choose. An exhibit shown on another website comes straight from the archive, sets no cookie there, and asks no other company for anything. Request logs are off by default. Contact details from visitors, depositors and narrators are deleted 30 days after a decision.

## 10. No AI use without consent

AI companies collect text from the web to train their models. A community should choose whether its records are used that way.

**In the code:** `robots.txt` turns away known AI crawlers unless the owner changes the setting. Crawlers can ignore this, so stewards who need more can keep files restricted. Storywell can use software to draft a transcript, read handwriting, describe a picture, and suggest names and dates. Each is off until a steward turns it on, runs only when a steward asks, and makes a draft that nobody else sees until a person has checked it. A recording is sent only when the narrator has said yes, and parts the narrator kept private are never sent. The sound goes to the speech recognition service in the archive's own Cloudflare account, and Cloudflare [says](https://developers.cloudflare.com/workers-ai/platform/data-usage/) it does not train AI models on it. Pictures and text go to the service the stewards chose, which can be their own Cloudflare account, a service they have a key for, or a computer of their own, and material that a depositor did not allow for AI tools is left out. Reading printed words, and handwriting if they choose it, happens in the steward's own browser, so the scan goes nowhere.
