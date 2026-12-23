---
name: prepare-a-catalog
description: Get an existing list of holdings, such as a spreadsheet or an export from PastPerfect, CatalogIt, Artwork Archive, ArchivesSpace, Omeka or Access, plus a folder of scans, ready to bring into Storywell. Use when someone wants to import, migrate, clean up or match a catalog.
---

# Prepare a catalog for Storywell

The import itself happens in the Desk, under **Items**, then **Bring in a catalog**. A steward does it, and everything arrives as private drafts. Read [docs/importing.md](../../../docs/importing.md) first.

## See whether you are needed

Ask what they have now, and find it under “Get it out of your program” in docs/importing.md. The steps there were read in each maker's own help pages. Follow them, and do not add menu names from memory.

The Desk reads most exports as they are: .xlsx, CSV, the .htm that PastPerfect 5 makes, .dbf, Word tables, Dublin Core, OAI-PMH, MARCXML, EAD, Omeka JSON, and a ZIP with a list and pictures together. It guesses the columns, and the person can change every guess. So do not convert a file that already works. Your help is worth having when:

- the list comes in several tables that belong together, such as artists in one and works in another
- one row holds several things, or one thing has several rows
- the file names mean nothing and no column holds them
- the program has no export, and only a printed report or a PDF can be had
- pictures are of a kind that visitors cannot see. The table “What happens to each kind of file” says which

**A folder of pictures and no list** needs no sheet. The Desk makes one draft for each picture, or for each front and back, and fills in the words typed in Lightroom or a scanning program. If captions are only in Lightroom's catalog, they have to choose Metadata, then Save Metadata to Files first.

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

Scans match by file name. The name begins with the object number: `1994.12.3.tif`, `1994.12.3_front.tif`, `1994.12.3-002.jpg`. PastPerfect's own names, such as `1994123-2.jpg`, are matched through the column IMAGEFILE, so leave them.

1. List the files, and match them to the numbers in the sheet.
2. Report three lists: matched, files with no row, and rows with no file.
3. If names have to change, copy the files into a new folder under the new names. Never rename the originals. Compare fingerprints (`shasum -a 256`) before and after. If the names mean nothing, such as `IMG_2231.jpg`, add a column with the file names to the sheet instead.
4. Leave the files as they are: no resizing, no cleaning. Storywell keeps the original and makes its own smaller copies. If visitors cannot see a kind, such as PSD or a camera's raw file, make a JPEG beside it and give them both.
5. Photographs may hold the place where they were taken. The import never copies it into a record, and visitors get a copy without it. Do not write it into the sheet yourself.

## Hand it over

Give them the CSV, the folder, the list of what you changed, and the list of what only they can decide. Then suggest that they bring in twenty rows first, look at them with a second steward, and do the rest after that. An import can be undone.
