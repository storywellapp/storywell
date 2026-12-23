---
name: prepare-a-catalog
description: Get an existing list of holdings, such as a spreadsheet or an export from PastPerfect, CatalogIt, Artwork Archive, ArchivesSpace, Omeka or Access, plus a folder of scans, ready to bring into Storywell. Use when someone wants to import, migrate, clean up or match a catalog.
---

# Prepare a catalog for Storywell

The import itself happens in the Desk, under **Items**, then **Bring in a spreadsheet**. A steward does it, and everything arrives as private drafts. Your work comes before: a clean sheet and files that match it. Read [docs/importing.md](../../../docs/importing.md) first.

## Before you open anything

Catalogs hold donors' names, addresses, prices and shelf locations. Tell them that you will read the sheet to prepare it, and let them remove those columns first if they prefer. Work on a copy. Never change their original.

## The sheet

1. Look at it: how many rows, which columns, how full each one is, three real values from each.
2. Say in a short table where each column would go in Storywell, and ask about the ones you cannot tell.
3. Make a new CSV in UTF-8:
   - one row for each item, headings in the first row
   - their own object numbers exactly as they are, including leading zeros. Spreadsheet programs turn `007` into `7` and `1994.10` into `1994.1`, so read every column as text
   - dates as they were written: "about 1890" stays "about 1890"
   - several subjects separated by semicolons
   - up to 10,000 rows. Split a longer list
4. **Do not improve the facts.** Do not guess dates, names or places, fill gaps, or rewrite descriptions. If old wording is demeaning, leave it and list those rows for the stewards to decide. Fix only what is plainly a slip of the keyboard, and list each fix.
5. Check: the same number of rows in and out, no number used twice, nothing cut short.

## The files

Scans match by file name. The name begins with the object number: `1994.12.3.tif`, `1994.12.3_front.tif`, `1994.12.3-002.jpg`.

1. List the files, and match them to the numbers in the sheet.
2. Report three lists: matched, files with no row, and rows with no file.
3. If names have to change, copy the files into a new folder under the new names. Never rename the originals. Compare fingerprints (`shasum -a 256`) before and after. If the names mean nothing, such as `IMG_2231.jpg`, add a column with the file names to the sheet instead.
4. Leave the files as they are: no resizing, no conversion, no cleaning. Storywell keeps the original and makes its own smaller copies.

## Hand it over

Give them the CSV, the folder, the list of what you changed, and the list of what only they can decide. Then suggest that they bring in twenty rows first, look at them with a second steward, and do the rest after that. An import can be undone.
