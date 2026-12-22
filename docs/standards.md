# Working with other museum and library systems

Storywell can hand its public records to other systems in formats they already read. Nothing here needs an account or a key. Every address answers as if a stranger were asking, so drafts, closed items and private lines of an interview are never included.

| What | Address | When it works |
| --- | --- | --- |
| IIIF manifest of an item | `/iiif/HS-0001/manifest.json` | When stewards allow any website |
| IIIF list of a collection | `/iiif/collection/harbor-street-mill` | When stewards allow any website |
| IIIF list of an exhibit | `/iiif/exhibit/harbor-street-mill/the-walkout` | When stewards allow any website |
| OAI-PMH, for library harvesters | `/oai` | Always, for collections that are listed |
| Spreadsheet of a collection | `/c/harbor-street-mill/catalog.csv` | Always |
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

## Search engines and link previews

Each public item page carries its facts as [schema.org](https://schema.org/ArchiveComponent) data and as Open Graph tags. A preview picture is included only when the file is open and the item has no note asking people to read it before looking. The archive asks search robots not to open files, so some services will show a preview without the picture.
