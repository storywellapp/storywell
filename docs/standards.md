# Working with other museum and library systems

Storywell can hand its public records to other systems in formats they already read. Nothing here needs an account or a key. Every address answers as if a stranger were asking, so drafts, closed items and private lines of an interview are never included.

| What | Address | When it works |
| --- | --- | --- |
| IIIF manifest of an item | `/iiif/HS-0001/manifest.json` | When stewards allow any website |
| IIIF list of a collection | `/iiif/collection/harbor-street-mill` | When stewards allow any website |
| IIIF list of an exhibit | `/iiif/exhibit/harbor-street-mill/the-walkout` | When stewards allow any website |
| OAI-PMH, for library harvesters | `/oai` | Always, for collections that are listed |
| Spreadsheet of a collection | `/c/harbor-street-mill/catalog.csv` | Always |
| Spreadsheet in Dublin Core | `/c/harbor-street-mill/dublin-core.csv` | Always |
| Guide to a collection, as EAD 2002 | `/c/harbor-street-mill/guide.xml` | When the guide is published |
| Facts for search engines and link previews | In each item page | When anyone may see the record |

## IIIF: pictures and recordings in someone else's viewer

IIIF is how museums and libraries open each other's pictures. Storywell speaks the [Presentation API 3.0](https://iiif.io/api/presentation/3.0/). To try it, open an item, copy its IIIF address from the bottom of the page, and paste it into a viewer such as Mirador.

**When it is on.** A viewer runs on other people's websites, so a collection has IIIF addresses only when its stewards have chosen to let any website show it. Otherwise, the addresses answer "not found". Naming a few websites is not enough, because a viewer can be on any website.

**What is in it.**

- Each picture is one page in the viewer. When the original is a kind browsers cannot show, such as TIFF, the web-size copy is shown and the original is offered as a download, if it is open.
- A recording plays with its length. An interview gives the public copy, and a transcript without the private lines.
- A document is shown as a small copy of its first page, with a link to the document.
- A note that asks people to read it before looking comes first in the description.
- A collection of more than 100 items opens as a list of smaller lists of 100.

**What is not offered.**

- There is no IIIF Image API, so a viewer loads whole pictures and cannot ask for a part of one.
- A recording whose length cannot be read from the file is offered as a link, without a player. Some recordings made in Safari are like this.
- An item with nothing to show has no manifest.

## OAI-PMH: being collected by a state or national library

[OAI-PMH 2.0](http://www.openarchives.org/OAI/openarchivesprotocol.html) lets a library collect records on a schedule. Give them the address `https://your-archive/oai`. Before you do, put an email address in Settings, because harvesters use it to reach you.

- **Formats.** `oai_dc` is simple Dublin Core. `oai_qdc` is qualified Dublin Core and says more. Offer `oai_qdc` first.
- **Sets.** Each listed collection is a set, named by the last part of its web address.
- **Dates.** `from` and `until` take a day or a time to the second, in UTC. Both ends are included.
- **Long lists** come 100 records at a time with a resumption token.
- **Records that go away.** When a record is withdrawn, made private, returned to draft, taken off the list or deleted for good, the next harvest is told that its number is gone. The answer holds the number and the date, without a title or a reason. A record that was never public is never mentioned.

| In Storywell | `oai_dc` | `oai_qdc` |
| --- | --- | --- |
| Title | `dc:title` | `dc:title` |
| By | `dc:creator` | `dc:creator` |
| Subjects | `dc:subject` | `dc:subject` |
| Summary, description, own fields | `dc:description` | `dc:description` |
| Date | `dc:date` | `dcterms:created` |
| Broad type (StillImage, Sound, Text) | `dc:type` | `dc:type` |
| Medium field, or the kind if there is none | `dc:format` (field only) | `dcterms:medium` |
| Dimensions field | `dc:format` | `dcterms:extent` |
| File type (image/jpeg) | `dc:format` | `dc:format` |
| Web address of the page | `dc:identifier` | `dc:identifier` |
| Item number, object number | `dc:identifier` (object number) | `dcterms:identifier` |
| Place | `dc:coverage` | `dcterms:spatial` |
| Collection, series | `dc:relation` | `dcterms:isPartOf` |
| Name of the archive | | `dcterms:provenance` |
| Small picture | `dc:relation` | `dcterms:hasFormat` |
| IIIF manifest | | `dcterms:isReferencedBy` |
| Citation | | `dcterms:bibliographicCitation` |
| Rights statement | `dc:rights` | `dc:rights` |

A date is sent as `1903-03-18`, `1903-03`, `1903` or `1970/1980` when it is certain. A date such as "about 1890" is sent as it was written.

### Digital Library of Georgia

The Digital Library of Georgia [accepts records by harvesting or by spreadsheet](https://dlg.usg.edu/participate/contribute), and DPLA collects from it four times a year. Start with the request form on that page. Its [minimum guidelines](https://docs.google.com/document/d/1LtCncs-uMcE4HRQzPuvXHcr9Is3Md223zmWz0shmB0w) (January 2022) ask for these:

| They ask for | What to do in Storywell |
| --- | --- |
| Title, creator, subject, date | Fill in the item. Use a subject list they accept. |
| URL and rights statement | Sent for every item. Choose the statement with care. |
| Place | Write it their way: `United States, Georgia, Clarke County, Athens`. |
| Type and format | Worked out from the kind of item and its files. |
| Medium | Add a field named Medium, with a term from the Getty's Art and Architecture Thesaurus. |
| Holding institution | The name of your archive in Settings. They ask for the Library of Congress form of the name. |

They want languages as three letters, such as `eng`. Storywell sends the language as it is stored, such as `en`, so tell them this when you apply.

### DPLA

DPLA does not collect from a single archive. It works through partners such as the Digital Library of Georgia. Its [metadata quality guidelines](https://docs.google.com/document/d/1dITqEYEWsMX1a2pLPmkL78k1LN2b4im03spn8_QFscY) need a title, the institution, a link and a rights statement, and recommend a type and a small picture at least 300 dots on its long side.

## The spreadsheet

`catalog.csv` lists every public record in a collection, with subjects, file types, the web address of the rights statement, a link to a small picture, the object number, the series and your own public fields. It opens in Excel, Numbers and Google Sheets. A library that cannot harvest can use this file.

`dublin-core.csv` holds the same public records under Dublin Core headings such as `dcterms:title`. Several values in one box are joined with ` | `. It is made for the CSV importer in Omeka S. We tried it in December 2026 with Omeka S 4.3 and CSV Import 2.7. All 58 records of three collections arrived, and every heading went to the right field by itself.

So that several values in one box become several values in Omeka, two settings are needed:

1. Under **Basic Settings**, set the multivalue separator to `|`.
2. Under **Map to Omeka S data**, tick the box above all the columns, press **Batch edit options**, tick **Use multivalue separator**, and press **Apply changes**.

The pictures are not in this file. A full copy from Safekeeping has them.

## The guide to a collection

A guide is what archivists call a finding aid. Stewards write it in the Desk, and a published one is at `/c/harbor-street-mill/guide`. The form asks for the ten parts that [DACS](https://saa-ts-dacs.github.io/) requires and says which are still missing.

`guide.xml` is the same guide as EAD 2002, for ArchivesSpace and similar programs. Each series is a `c01` and each item in it a `c02`, with a link to the item’s page. It holds only what everyone may see, whoever downloads it. ArchivesSpace refuses a file without dates, an amount and a language, so where nobody has written them the file says “undated”, counts the items described online, and marks the language as undetermined. We checked files against the EAD 2002 schema and followed the rules in ArchivesSpace’s own importer, but have not yet loaded one into a running ArchivesSpace.

## Rights, licenses and standard terms

An item carries one of the twelve statements from RightsStatements.org, or a Creative Commons license if you own the rights. Its web address goes into every feed.

Under **Use this** on an item's page, anyone can download a citation for a reference program:

| Address | Format | For |
|---|---|---|
| `/i/HS-0011/cite/ris` | RIS | Zotero, EndNote, Mendeley, RefWorks |
| `/i/HS-0011/cite/bib` | BibTeX | LaTeX |
| `/i/HS-0011/cite/json` | CSL-JSON | Zotero, Pandoc |

They hold what the public page holds, with the credit line and the rights statement. A name stays in one piece, because nobody has said which part of it is the family name.

A steward can make a record of something that another place keeps from its address at the Library of Congress, the Digital Library of Georgia, the Internet Archive or Wikimedia Commons. The record is read once, when the button is pressed. Pictures stay where they are.

A steward can look up a subject or a name at the Library of Congress. The words typed are sent only when the button is pressed, and they go through your own server. The address of the chosen term is kept and goes out in the library feed.

## Search engines and link previews

Each public item page carries its facts as [schema.org](https://schema.org/ArchiveComponent) data and as Open Graph tags. A preview picture is included only when the file is open and the item has no note asking people to read it before looking. The archive asks search robots not to open files, so some services will show a preview without the picture.
