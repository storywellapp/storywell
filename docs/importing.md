# Bringing in a catalogue

This is for a registrar or a volunteer who already has a list of what the museum holds, in PastPerfect, CatalogIt, Airtable, Excel or Google Sheets, and perhaps a folder of scans. Storywell reads the list, turns each row into a private draft, and matches the scans to the right items by their file names.

You need to be a steward of the collection. Nothing you bring in can be seen by visitors until two stewards have agreed to publish it.

## Prepare the sheet

Save or export your catalogue as **CSV**, or as an Excel workbook (.xlsx). In Excel, choose Save As and pick “CSV UTF-8”, which keeps accents. In Google Sheets, choose File, Download, Comma-separated values. If you have an older Excel file ending in .xls, save it as one of these first.

- **One row for each item**, with the headings in the first row. A title above the headings and blank rows are fine. Storywell skips them and says so.
- **One sheet.** From a workbook with several sheets, only the first visible one is read.
- **Up to 10,000 rows at a time.** Split a longer list into parts.
- **Keep your object numbers.** The number you already use, such as 1994.12.3, is kept beside the number Storywell gives. It is how scans are matched, and how you find a thing on the shelf.
- **Write dates as you know them.** “about 1890”, “March 1893” and “1890-1895” are all kept as written. To place an item in time, Storywell needs a year with four digits.
- **Separate subjects** with semicolons, or with the | sign. Commas stay inside a subject, so “Moss, Ada” is one subject.

You do not need to rename your headings. Storywell guesses where each column goes and you can change every guess.

## Name the scans

A scan is matched by its file name. Begin the name with the object number, and put anything else after it:

- `1994.12.3.tif`
- `1994.12.3_front.tif` and `1994.12.3_back.tif`
- `1994.12.3-001.jpg`, `1994.12.3-002.jpg`
- `1994.12.3a.jpg`, `1994.12.3b.jpg`

Several files for one number become several files on one item. They are put in order: the plain number first, then the front, then the others by number or letter, then the back.

If your files have names of their own, such as `IMG_2231.jpg`, add a column to the sheet with the file name. For several files, separate the names with semicolons. The names in the sheet are used first, and the order in the sheet is kept.

## Bring in the sheet

Open **Items** and choose **Bring in a spreadsheet**.

1. **Choose the file.** It is read in your browser. Nothing is sent yet.
2. **Match the columns.** Each column is shown with three real values from your sheet. Choose where it goes: one of Storywell’s boxes, a field your collection already has, a new field, or nowhere. A new field, such as Medium or Shelf, is for stewards only unless you say that visitors may see it. The columns you leave out are listed.
3. **Check the rows.** Storywell tells you about rows with no title, dates it cannot place, rights it does not recognise, numbers used twice, numbers that are already in the collection, and text that is too long for its box. For each one it says what will happen, and where there is a choice you make it here. You can page through the rows and see how each will look.
4. **Bring them in.** A few thousand rows usually take a minute or two. If the connection drops, Storywell tries again. If the page closes, open the import from the list, choose the same file, and it carries on. Nothing is added twice.

### What happens to words that do not fit

Nothing is thrown away without telling you.

- **Rights.** Only an exact statement from RightsStatements.org, or a named Creative Commons license, is taken as one. Phrases like “public domain” or “ask the family” go in the rights note, and the item says “Copyright not evaluated” until a person decides.
- **Kinds of things.** Storywell has a short list of kinds, such as Photograph, Letter and Object. A word like “Quilt” is saved as Textile or clothing, and “Quilt” is kept as a subject.
- **Long text.** The box gets the beginning, and the whole text goes at the end of the description. A few very long texts are cut short, and these are listed by row before you go on.

### Headings from other programs

Storywell knows the usual headings from Artwork Archive, PastPerfect (its field codes too), Omeka, ArchivesSpace and CONTENTdm. When a column matches a standard field you have not switched on, such as “What it is made of”, it offers to switch it on for you. Every field the importer makes starts private, until you tick that visitors may see it.

### Columns that need care

Storage places, donors, prices, addresses and names of living people belong in fields that only stewards see. Storywell suggests this for headings it recognises, but it cannot recognise them all. The **Source** box is shown to visitors, so check that column in a PastPerfect export, where it is often the donor.

## Add the scans

After the rows are in, the page for the import asks for the scans. Choose the whole folder. Before anything is sent you will see:

- **Matched** files, which are sure.
- Files **to check**, where Storywell has a guess and says why it is not sure. For example, `1994.12.3.4.jpg` could be the fourth picture of 1994.12.3, or a different object that is missing from the sheet. Nothing doubtful is sent unless you tick it.
- Files that were **not matched**. You can type the number of the item each belongs to.
- Items that have **no file**.

Then press the button and keep the page open. Large folders take as long as your connection needs. If you stop, come back and choose the same folder again: files that already arrived are not sent again. Files can be added this way while an item is a draft. After that, use the item’s own page.

## Publish many at once

Open **Items**, or follow **See them in Items** from the import. Tick the items, or choose all of them, and then:

- set **who can see them**,
- set their **series**,
- **send them for review**, answering the four questions once for the whole group.

A second steward opens Items, shows what is in review, ticks the group and approves it. Every item still follows the rules it would follow alone, and has its own line in the history. An item that a rule stops is left as it was, and you are told why. Interviews are never published in a group, because each narrator has a say.

Only answer yes for a group if it is true of everything in it. It is often easier to work through one series at a time.

## Undo

Every import has its own page, listed under **Bring in a spreadsheet**. **Undo this import** removes its drafts and their files. Items stay if someone has worked on them since, if they are no longer drafts, or if something else uses them, such as a story or the printed code on a sign. The page says how many will stay, and why, before you decide. It asks for your passkey.

Numbers that Storywell gave to removed items are not used again.

## Fill in what is missing, in a spreadsheet

Some work is easier in a spreadsheet. At the foot of **Items**, stewards can **download this collection as a spreadsheet**. It has every box, your own fields and your object numbers, but not items that were withdrawn. It holds drafts and private fields, so treat it like the records themselves.

Fill in empty cells and bring the sheet back in the same way. Storywell finds each item by its number and **fills empty boxes only**. Words that are already there are never replaced, even if you changed them in the sheet, and titles stay as they are. To change words that are already there, use the item’s own page.

If an item is published, new words that visitors would see send it back for review, so it leaves public view until a second steward approves. You are asked before this happens.

## Limits and costs

Cloudflare’s free plan lets a database write 100,000 rows a day, and one item takes about thirty of them once its subjects, its own fields and its place in search are counted. In our test a catalogue of 2,344 items, each with three subjects and four fields, used about 73,000. So the free plan can take in around three thousand items a day, and fewer if you add scans on the same day. If the limit is reached, the import stops, and you can carry on the next day with the same file. The paid plan has room for far more.

A collection can have 40 fields of its own (standard fields do not count), and each value can be 2,000 letters long. Send longer columns to **Description**, which holds 20,000.
