# Bringing in a catalog

This is for a registrar, an artist or a volunteer who already has a list, a folder of pictures, or both. Storywell reads the list, turns each row into a private draft, and matches the pictures to the right items by their file names. If there is no list, it makes one draft for each picture.

You need to be a steward of the collection. Nothing you bring in can be seen by visitors until two stewards have agreed to publish it, and an import can be undone.

Open **Items**, choose **Bring in a catalog**, and choose what you have now. The page shows the steps for that program. The same steps are below, so that you can print them.

## Get it out of your program

We read these steps in each maker’s own help pages in December 2026. Menus move, so each part ends with links to those pages.

### A folder of pictures and no list

- In Lightroom Classic, captions stay in Lightroom until you write them into the pictures. Select all the photographs, then choose **Metadata**, then **Save Metadata to Files**.
- In Photos on a Mac, select the pictures and choose **File**, then **Export**. In the options, tick **Title, Keywords, and Caption**. Leave **Location Information** off.
- From Google Photos, use Google Takeout. It puts a small .json file beside each picture with its description. Keep those files in the folder.
- Put all the pictures in one folder on this computer. Folders inside it are fine.

Read in the help pages of [Adobe](https://helpx.adobe.com/lightroom-classic/desktop/organize-photos-in-lightroom-classic/metadata-basics-actions.html), [Apple](https://support.apple.com/guide/photos/export-photos-videos-slideshows-and-memories-pht6e157c5f/mac), [Google](https://support.google.com/photos/answer/3024190?hl=en).

### A list on paper or in Word

- If the list is in Word or Google Docs, select the table or the list there, copy it, and paste it below. You can also choose the Word file itself, if it ends in .docx.
- If it is on paper, or in your head, download a sample sheet below. Open it in Excel or Google Sheets, type over the three examples, and use one row for each thing. Save it, and choose it here.

For the pictures:

- Scan or photograph the things, and name each picture after the number in your sheet, such as 2024.1.jpg. If they already have names, type those in the File names column.
- Keep the pictures in one folder. You add them after the list is in.

### Excel or Google Sheets

If you save as CSV from Excel, pick “CSV UTF-8”, which keeps accents. Excel in a web browser does not offer that, so use .xlsx there.

1. In Excel, save the workbook as usual, so that its name ends in .xlsx. There is no need to change it to anything else.
2. In Google Sheets, choose **File**, then **Download**, then **Microsoft Excel (.xlsx)**.
3. If the workbook has several sheets, you choose which one here. Bring in the others afterwards, one at a time.

For the pictures:

- Pictures placed inside a sheet do not come out with it. Find the picture files themselves and put them in one folder.
- Name each picture after the number in your sheet, or give the sheet a column with the file names.

Read in the help pages of [Microsoft](https://support.microsoft.com/en-us/excel/save-a-workbook-to-text-format-txt-or-csv), [Microsoft, on Excel for the web](https://techcommunity.microsoft.com/blog/microsoft365insiderblog/export-to-csv-in-excel-for-the-web/4224007), [Google](https://support.google.com/docs/answer/49114?hl=en).

### Airtable

1. Open the base in a web browser on a computer, and go to a grid view that shows every record and every field. A filter or a hidden field leaves things out.
2. Press the small arrow beside the name of the view, then **Download CSV**.
3. Do the same for each table you want to bring in.

For the pictures:

- The CSV holds only the names of the pictures, and links that stop working after a few hours.
- In the grid, select the cells that hold the pictures, right-click, and choose **Download all selected attachments**. It takes up to 1,000 at once.
- Keep the names they have. Storywell matches them to the names in the CSV.

Read in the help pages of [Airtable, on views](https://support.airtable.com/articles/5189551686-getting-started-with-airtable-views), [Airtable, on attachments](https://support.airtable.com/articles/9139007724-attachment-fields-in-airtable), [Airtable, on links that end](https://support.airtable.com/articles/9671148410-airtable-attachment-url-behavior).

### Microsoft Access

1. Open the database and select the table with your list, in the pane on the left.
2. Open the **External Data** tab and, in the **Export** group, press **Excel**.
3. Give the file a name, pick **Excel Workbook (.xlsx)**, and press **OK**.

For the pictures:

- Access never puts pictures in the export. Look at how your database keeps them.
- If a field holds the name or the path of each picture, the pictures are in a folder of their own. Copy that folder.
- If the field shows a paper clip, open a record, double-click the paper clip, and press **Save All**. This is done one record at a time.
- If the pictures are inside an older kind of field, called OLE Object, ask whoever looks after the database for help. We found no simple way to take out many at once.

Read in the help pages of [Microsoft, on exporting](https://support.microsoft.com/en-us/access/export-data-to-excel), [Microsoft, on attachments](https://support.microsoft.com/en-us/access/attach-files-and-graphics-to-the-records-in-your-database).

### FileMaker

1. Open the database on a computer and show all the records you want.
2. Choose **File**, then **Export Records**. Give the file a name, and choose **Excel Workbooks (.xlsx)** as the type.
3. In **Specify Field Order for Export**, choose **Current Table** to see every field. Move over the ones you want, and press **Export**.

For the pictures:

- For a few pictures, click the picture in a record and choose **Edit**, then **Export Field Contents**. Name each file after the number of the record.
- For many, somebody has to write a short script in FileMaker that goes through the records and saves each picture. The maker’s help has an example. If a person built the database for you, ask them.

Read in the help pages of [Claris, on exporting](https://help.claris.com/en/pro-help/content/exporting-data.html), [Claris, on pictures](https://help.claris.com/en/pro-help/content/exporting-field-contents.html), [Claris, an example script](https://help.claris.com/en/pro-help/content/script-examples.html).

### PastPerfect 5

The export is part of PastPerfect 5, and we found no charge for it in their help pages.

1. On the Main Menu, press **Utilities**, then **Export**.
2. Under **Export Data from this Table**, choose **Objects**. Photos, Archives and Library are separate, so repeat these steps for each one you use.
3. For **Fields to Export** choose **All**, and for **Records to Export** choose **All**.
4. For **Output File Type** choose **Excel/HTML**. Do not choose Excel 2 or Excel 5, because they cut every long description after 254 letters.
5. Press **Export Now**. The file goes in the folder c:\pp5reports unless you chose another. Its name ends in .htm, and you can choose it here as it is.
6. Compare the number of records with the number PastPerfect shows, in case some were left behind.

For the pictures:

- The pictures are usually in the folder c:\pp5\images, in folders called 001, 002 and so on. If several computers share PastPerfect, look on the one that holds the data. Copy the whole Images folder.
- Leave the names as they are. The column IMAGEFILE holds the name of each first picture, and Storywell finds the others, which end in -2, -3 and so on.

Read in the help pages of [PastPerfect, on exporting](https://museumsoftware.com/WebHelp/Chapters/PP5-25e.htm), [PastPerfect, common questions](https://pastperfect.zendesk.com/hc/en-us/articles/360023357934-How-do-I-export-data-from-PastPerfect), [PastPerfect, on pictures](https://pastperfect.zendesk.com/hc/en-us/articles/360023439353-How-do-I-attach-an-image-to-a-record).

### PastPerfect Web Edition

You can make the list yourself. For many pictures you will need PastPerfect’s help, so ask early.

1. Go to **Catalogs** and make a filter that finds everything you want to bring in.
2. Open **Options**, and move each field you want from **Available Fields** to **Included Fields**. Fields that you do not move are left out of the file.
3. Press **Apply**, then **Export to CSV**.

For the pictures:

- For a few pictures, open **Image Management**, then **Download Image** for each one.
- We found no way in their help pages to download all the pictures at once. Ask PastPerfect’s support for a copy of them, at support@museumsoftware.com or 1-800-562-6080.

Read in the help pages of [PastPerfect, on exporting](https://pastperfect.zendesk.com/hc/en-us/articles/34544288278167-How-do-I-export-data-from-Web-Edition), [PastPerfect, on pictures](https://museumsoftware.com/we/Collections_ImageManagement.html).

### CatalogIt

Export while your subscription is running. An account that has ended can be read but not exported until you subscribe again.

1. Go to **All Entries**, open the **Actions Menu**, and choose **Export**.
2. For the properties choose **All**, and for the file type choose **CSV**. Where it asks about details that repeat, choose **All Data**.
3. For **Media to Include** choose **All**, and for **Basename Prefix** choose **Entry/Object ID**, so that each picture is named after its object.
4. Press **Export**. An email brings you a CSV file and a ZIP file with the pictures.

For the pictures:

- Choose the CSV and the ZIP here together. There is no need to unzip it.

Read in the help pages of [CatalogIt, on exporting](https://support.catalogit.app/basic-features/exporting-data-images-and-files), [CatalogIt, common questions](https://support.catalogit.app/faq).

### Artwork Archive

Every plan can export the list.

1. Go to **Artwork**, then **Pieces**, and press **New Report**.
2. Choose **Export to CSV**. The file downloads, and it is also kept under **Reports/Docs**.

For the pictures:

- The file holds a web address for each picture, and not the pictures.
- If you still have your own folder of pictures, use that. Storywell matches them by name, so check that the names are the ones you uploaded.
- If not, open each piece, find **Original Image Files**, press **Actions**, then **Download**. For many pieces, ask their support whether they can send all of them, at info@artworkarchive.com.

Read in the help pages of [Artwork Archive, on exporting](https://help.artworkarchive.com/en/articles/7866188-how-to-export-your-collection-data-to-csv-or-xls), [Artwork Archive, on pictures](https://help.artworkarchive.com/en/articles/426814-how-to-download-and-share-your-original-artwork-image-files).

### Omeka Classic

1. If your site has the plugin called Exports, open **Exports**, then **Create an Export**. For the record type choose **Item**, and for the format choose **CSV**. You can choose the ZIP file here as it is.
2. If it does not, open the page of your site that lists all the items. Its address ends in items/browse. Add ?output=omeka-xml to the end, press Enter, and save the page as a file. This holds only what the public can see, and one page of items at a time. For the next page, add &page=2.

For the pictures:

- The original pictures are on the web server, in the folder files/original. Ask whoever looks after the website for a copy of that folder.
- Omeka gives those files new names. A list made with ?output=omeka-xml holds the new names, so the pictures match by themselves.

Read in the help pages of [Omeka, on addresses that give data](https://omeka.org/classic/docs/Technical/Output_Formats/), [Omeka, on the Exports plugin](https://omeka.org/classic/docs/Plugins/Exports/).

### Omeka S

Bulk Export is free, and somebody who looks after the website has to add it.

1. If your site has the module called Bulk Export, use it to save the items as **CSV**. The module called CSV Import only brings things in.
2. If it does not, open the address of your site with /api/items?per_page=100 at the end, and save the page as a file. For the next hundred, add &page=2. This holds only what the public can see.

For the pictures:

- Bulk Export can also make a ZIP of the original files. Without it, ask whoever looks after the website for a copy of the folder called files/original.

Read in the help pages of [Omeka, on Bulk Export](https://omeka.org/s/modules/BulkExport/), [Omeka, on addresses that give data](https://omeka.org/s/docs/developer/api/rest_api/).

### ArchivesSpace

1. Open the resource in the staff pages, and press **Export**.
2. Point at **Download EAD**. Tick **Include DAO tags**, so that links to scans come too. Either kind of EAD can be read here.
3. Leave **Include unpublished** off unless you want the notes that your staff keep to themselves.
4. Press **Download EAD**, and choose the .xml file here. Series become series, and what they hold becomes items.

For the pictures:

- ArchivesSpace keeps only the address of each scan. Copy the scans from wherever those addresses point, such as a shared drive, into one folder.

Read in the help pages of [Atlas Systems, on exporting EAD](https://docs.atlas-sys.com/archivesspace/importing-and-exporting/export-ead), [University of Florida, on ArchivesSpace](https://guides.uflib.ufl.edu/c.php?g=419550&p=5871966).

### CONTENTdm

For the pictures you need OCLC’s help, so ask early.

1. In CONTENTdm Administration, open the **collections** tab and press **export**.
2. Choose **Tab-delimited**, and tick **Return field names in first record**.
3. Press **Next**, then right-click the link to the file and save it. Its name ends in .txt, and you can choose it here as it is.

For the pictures:

- The export has no pictures in it. Ask OCLC Support for a copy of the collection. They give it with the pictures.
- If you still have the original scans, use those, and check that their names match a column in the file.

Read in the help pages of [OCLC, on exporting](https://help.oclc.org/Metadata_Services/CONTENTdm_classic_version/CONTENTdm_Administration/Collection_administration/090Export_metadata), [OCLC, on pictures](https://help.oclc.org/Metadata_Services/CONTENTdm/Troubleshooting/Export_does_not_contain_images).

### TMS or eMuseum

What you can export depends on what your account is allowed to do.

1. In TMS Collections, find the objects, show them as a list, and press **Download** for an Excel file.
2. In the older TMS on a computer, show the **List View**, right-click it, and choose **Export**, then **Excel**, then **All Rows**.
3. Only the columns in that list view are exported. If the file name of the picture is not one of them, ask whoever looks after TMS to add it.
4. With only eMuseum, open the page of your site that lists the objects, put /json at the end of its address, and save the page as a file. It gives 100 at a time. For the next hundred, add ?page=2.

For the pictures:

- In TMS Collections, put the pictures in a **Media Working List**, select them, and press **Download**. For a whole collection, ask whoever looks after TMS, or Gallery Systems.

Read in the help pages of [Help for TMS Collections, kept by the University of Tübingen](https://www.unimuseum.uni-tuebingen.de/fileadmin/content/Intranet/TMSCollectionsHelp_v1_noConfig.pdf), [Gallery Systems, on eMuseum](https://help.gallerysystems.com/emuseum/emuseum-api), [Williams College Museum of Art, on the older TMS](https://medium.com/wcma-digital/open-data-from-tms-for-all-5c68b5adcad6).

### Something else

- Look in your program for a menu called Export, Reports, Download or Save As. Excel (.xlsx) or CSV is best.
- These can be read too: a web page with a table, a Word file, a DBF database table with its .dbt or .fpt file, JSON, and the XML files that libraries and archives use, which are Dublin Core, OAI-PMH, MARCXML and EAD.
- If the program has no export, ask its maker for a copy of your records as a spreadsheet. They are your records.

For the pictures:

- Put the pictures in one folder. Name each after the number in your list, or give the list a column with the file names.

## Files that can be read as a list

Choose the file as your program saved it. There is no need to open it in Excel first, and opening it there can change numbers and dates.

| Kind | Ends in | What to know |
|---|---|---|
| Excel workbook | .xlsx | Every visible sheet is read, and you choose one. An older .xls has to be saved as .xlsx first. |
| CSV or text | .csv, .tsv, .txt | Commas, semicolons or tabs. If accents look wrong, the next page lets you change how the letters are read. |
| Web page with a table | .htm, .html | PastPerfect 5 makes these. |
| Word | .docx | A table, or a list with one thing on each line. An older .doc has to be saved as .docx first. |
| Database table | .dbf | Choose the file with the same name that ends in .dbt or .fpt at the same time. It holds the long texts. |
| Dublin Core, OAI-PMH, MARCXML | .xml | One record becomes one item. |
| EAD 2002 and EAD3 | .xml | Series become series, and what they hold becomes items. |
| Omeka and eMuseum | .json, .xml | A page saved from the website. |
| JSON | .json, .jsonl | A list of records. One record on each line can be read too. |
| FileMaker | .xml, .mer | The .mer file holds the headings. A .csv or .tab from FileMaker has none, so use .xlsx, .xml or .mer. |
| Packed library records (MARC) | .mrc | Catalog records only. A library’s list of names or subjects has no things in it. |
| ZIP | .zip | With a list, with pictures, or with both. A ZIP inside it is opened too. A ZIP with a password has to be unzipped first. |

You can also copy a table from Word, Excel, Google Docs or a web page and paste it.

Files are read in your browser. Nothing is sent until you have checked it.

## Prepare the sheet

You do not need to rename your headings. Storywell guesses where each column goes and you can change every guess.

- **One row for each item**, with the headings in the first row. A title above the headings and blank rows are fine. Storywell skips them and says so. If there are no headings, untick **The first row holds the headings**.
- **Up to 25,000 rows at a time.** Split a longer list into parts.
- **More columns than you need are fine.** A collection can have 40 fields of its own, and some programs give a hundred columns or more. The fullest ones get a field each. The rest go together into one field called Other details, for stewards only, each under its own heading.
- **Keep your object numbers.** The number you already use, such as 1994.12.3, is kept beside the number Storywell gives. It is how scans are matched, and how you find a thing on the shelf.
- **Write dates as you know them.** “about 1890”, “March 1893” and “1890-1895” are all kept as written. To place an item in time, Storywell needs a year with four digits.
- **Separate subjects** with semicolons, or with the | sign. Commas stay inside a subject, so “Moss, Ada” is one subject.

### Start from a sample sheet

Under **A list on paper or in Word** there are three sample sheets to download, each as Excel and as CSV: for a museum, for a family or a community group, and for an artist. Each has the usual columns and three examples to type over. In the Excel ones, 1994.10 stays 1994.10.

## Name the scans

A scan is matched by its file name. Begin the name with the object number, and put anything else after it:

- `1994.12.3.tif`
- `1994.12.3_front.tif` and `1994.12.3_back.tif`
- `1994.12.3-001.jpg`, `1994.12.3-002.jpg`
- `1994.12.3a.jpg`, `1994.12.3b.jpg`

Several files for one number become several files on one item. They are put in order: the plain number first, then the front, then the others by number or letter, then the back.

If your files have names of their own, such as `IMG_2231.jpg`, add a column to the sheet with the file name. For several files, separate the names with semicolons. The names in the sheet are used first, and the order in the sheet is kept.

## Bring in the list

1. **Choose the file**, or several at once. A list and its pictures can be chosen together, or in one ZIP.
2. **Match the columns.** Each column is shown with three real values. Choose where it goes: one of Storywell’s boxes, a field your collection already has, a new field, or nowhere. The first three records are shown as they will look, and change as you choose. A new field, such as Medium or Shelf, is for stewards only unless you say that visitors may see it. The columns you leave out are listed. If [help from software](helpers.md) is on, it can suggest a place for headings Storywell does not recognize.
3. **Check the rows.** Storywell tells you about rows with no title, dates it cannot place, rights it does not recognise, numbers used twice, numbers that are already in the collection, and text that is too long for its box. For each one it says what will happen, and where there is a choice you make it here. You can page through the rows and see how each will look.
4. **Bring them in.** A few thousand rows usually take a minute or two. If the connection drops, Storywell tries again. If the page closes, open the import from the list, choose the same file, and it carries on. Nothing is added twice.

The next time you bring in a list from the same program, the columns start where you put them last time. You can go back to the guesses.

### What happens to words that do not fit

Nothing is thrown away without telling you.

- **Rights.** Only an exact statement from RightsStatements.org, or a named Creative Commons license, is taken as one. Phrases like “public domain” or “ask the family” go in the rights note, and the item says “Copyright not evaluated” until a person decides.
- **Kinds of things.** Storywell has a short list of kinds, such as Photograph, Letter and Object. A word like “Quilt” is saved as Textile or clothing, and “Quilt” is kept as a subject.
- **Long text.** The box gets the beginning, and the whole text goes at the end of the description. A few very long texts are cut short, and these are listed by row before you go on.

### Headings from other programs

Storywell knows the usual headings from Artwork Archive, PastPerfect (its field codes too), CatalogIt, TMS, Omeka, ArchivesSpace and CONTENTdm. When a column matches a standard field you have not switched on, such as “What it is made of”, it offers to switch it on for you. Every field the importer makes starts private, until you tick that visitors may see it.

### Columns that need care

Storage places, donors, prices, addresses and names of living people belong in fields that only stewards see. Storywell suggests this for headings it recognises, but it cannot recognise them all. The **Source** box is shown to visitors, so check that column in a PastPerfect export, where it is often the donor.

## Bring in a folder of pictures

Choose **A folder of pictures and no list**, and then the folder. Each picture becomes one draft.

- **Words inside the pictures.** Titles, captions, makers, dates, copyright and keywords that somebody typed in Lightroom, Bridge, Photos or a scanning program fill in the boxes. If there are none, the title comes from the file name.
- **Where a picture was taken is never copied into a record.** If the camera wrote the place into the file, or somebody typed a street or an address into it, visitors get a copy without it, as with every photograph in Storywell.
- **The day the camera wrote** becomes the date only for photographs, and you can turn that off. For pictures of paintings, objects or letters it is left out, because it is not the day the thing was made.
- **Pictures that belong together.** Names that end in _front and _back, or in page numbers, become one item. You see each group before anything is sent, and can take it apart or join it to the one above. You can also say that everything in one folder is one thing.
- **Folders.** The names of the folders can become the series.

## Add the scans

If you chose pictures together with the list, they are matched as soon as the rows are in. If not, the page for the import asks for them. Choose the whole folder, or a ZIP of it. Before anything is sent you will see:

- **Matched** files, which are sure.
- Files **to check**, where Storywell has a guess and says why it is not sure. For example, `1994.12.3.4.jpg` could be the fourth picture of 1994.12.3, or a different object that is missing from the sheet. Nothing doubtful is sent unless you tick it.
- Files that were **not matched**. You can type the number of the item each belongs to.
- Items that have **no file**.

Then press the button and keep the page open. Large folders take as long as your connection needs. If you stop, come back and choose the same folder again: files that already arrived are not sent again. Files can be added this way while an item is a draft. After that, use the item’s own page.

## What happens to each kind of file

Storywell always keeps the file you give it, exactly as it is. What visitors see depends on the kind. If visitors cannot see one, add a copy in another kind to the same item.

| Kind | What visitors get | What to do first |
|---|---|---|
| JPEG, PNG, WebP, GIF | The picture. | Nothing. |
| TIFF | A smaller copy that Storywell makes in your browser, from the first page of the file. Files over 320 MB can only be downloaded, and so can some kinds, such as CMYK or a black-and-white scan packed the way a fax is. | If you see that it cannot be shown, add it with Safari on a Mac, which opens more kinds. Or add a JPEG made with GIMP. |
| HEIC, from an iPhone | A copy, if you add it with Safari on a Mac, iPhone or iPad. With another browser there is no picture. It can then be downloaded, unless it carries the place where it was taken. | Use Safari, or save it as JPEG with GIMP or with Preview on a Mac. |
| PSD | Nothing, until a steward opens the file to visitors. A PSD can hold whole photographs, and Storywell cannot tell whether one of them carries a place. After that it is a download, with no picture. | Save a JPEG or a TIFF with GIMP, and add both. |
| RAW, such as CR2, NEF, ARW, DNG | A download, and usually no picture. CR3 stays with the stewards until one of them opens the file, because Storywell cannot tell whether it carries a place. | Make a JPEG with darktable, and add both. |
| PDF | Its pages to read. The words in it can be searched. | Nothing. |
| Word, plain text, email (.eml) | A download. | In Word choose File, Save As, PDF. In LibreOffice choose File, Export As, Export as PDF. |
| WAV, MP3, M4A, FLAC, OGG | A player. | Nothing. WAV files are large, so an MP3 beside one helps people on phones. |
| WMA, AMR | A download. No browser plays them. | Make an MP3 or a WAV with Audacity. It needs the free FFmpeg library for this. |
| MP4, WebM | A player. | Nothing. |
| MOV, MKV, 3GP | A player if the visitor’s browser can play the film, and a download if it cannot. New iPhones often make a kind that some browsers cannot play. | Make an MP4 with HandBrake. |
| AVI, WMV, MPG | A download. No browser plays them. | Make an MP4 with HandBrake. |
| GLB | An object that visitors can turn around. | Export it with its pictures inside the one file. |

An empty file is not taken, and you are told which one. A picture or a PDF that does not open is kept as it is, and you are told that it may be damaged. The small files that a Mac or Windows adds, such as Thumbs.db, are left out.

These programs are free: [GIMP](https://www.gimp.org/), [darktable](https://www.darktable.org/), [Audacity](https://www.audacityteam.org/manual/installing-ffmpeg/), [HandBrake](https://handbrake.fr/) and [LibreOffice](https://www.libreoffice.org/). Keep your originals. A copy made for visitors does not replace them.

## Publish many at once

Open **Items**, or follow **See them in Items** from the import. Tick the items, or choose all of them, and then:

- set **who can see them**,
- set their **series**,
- **send them for review**, answering the four questions once for the whole group.

A second steward opens Items, shows what is in review, ticks the group and approves it. Every item still follows the rules it would follow alone, and has its own line in the history. An item that a rule stops is left as it was, and you are told why. Interviews are never published in a group, because each narrator has a say.

Only answer yes for a group if it is true of everything in it. It is often easier to work through one series at a time.

## Undo

Every import has its own page, listed under **Bring in a catalog**. **Undo this import** removes its drafts and their files. Items stay if someone has worked on them since, if they are no longer drafts, or if something else uses them, such as a story or the printed code on a sign. The page says how many will stay, and why, before you decide. It asks for your passkey.

Numbers that Storywell gave to removed items are not used again.

## Fill in what is missing, in a spreadsheet

Some work is easier in a spreadsheet. At the foot of **Items**, stewards can **download this collection as a spreadsheet**. It has every box, your own fields and your object numbers, but not items that were withdrawn. It holds drafts and private fields, so treat it like the records themselves.

Fill in empty cells and bring the sheet back in the same way. Storywell finds each item by its number and **fills empty boxes only**. Words that are already there are never replaced, even if you changed them in the sheet, and titles stay as they are. To change words that are already there, use the item’s own page.

If an item is published, new words that visitors would see send it back for review, so it leaves public view until a second steward approves. You are asked before this happens.

## Limits and costs

Cloudflare’s free plan lets a database write 100,000 rows a day, and one item takes about thirty of them once its subjects, its own fields and its place in search are counted. In our test a catalog of 2,344 items, each with three subjects and four fields, used about 73,000. So the free plan can take in around three thousand items a day, and fewer if you add scans on the same day. If the limit is reached, the import stops, and you can carry on the next day with the same file. The paid plan has room for far more.

A collection can have 40 fields of its own (standard fields do not count), and each value can be 2,000 letters long. Send longer columns to **Description**, which holds 20,000.
