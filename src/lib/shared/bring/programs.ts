/**
 * How to get a list, and the pictures that go with it, out of each program
 * people keep collections in. The steps were read in the makers' own help pages
 * on December 22, 2026. `sources` holds those pages, and docs/importing.md
 * repeats the steps with the links, which a test compares. Words between ** are
 * what the button or menu is called in that program.
 *
 * Where a maker's page says nothing about something, the step says so or sends
 * the person to the maker. Do not fill a gap here from memory.
 */
export type ProgramKey =
	| 'pastperfect' | 'pastperfect-web' | 'catalogit' | 'artwork-archive' | 'omeka' | 'omeka-s' | 'archivesspace' | 'contentdm' | 'tms'
	| 'excel' | 'airtable' | 'access' | 'filemaker' | 'pictures' | 'paper' | 'other';

export interface Program {
	key: ProgramKey;
	label: string;
	/** A few words under the name, where the name alone may not be enough. */
	hint?: string;
	/** Getting the list out, in order. */
	list: string[];
	/** Getting the pictures out. */
	pictures: string[];
	/** Something to know before starting: a cost, a limit, or who has to help. */
	know?: string;
	/** Whether pasting a table is a sensible way in. */
	paste?: boolean;
	sources: [string, string][];
}

export const PROGRAM_GROUPS: { label: string; keys: ProgramKey[] }[] = [
	{ label: 'No list yet, or not in a program', keys: ['pictures', 'paper'] },
	{ label: 'A spreadsheet or a database', keys: ['excel', 'airtable', 'access', 'filemaker'] },
	{ label: 'A program for collections', keys: ['pastperfect', 'pastperfect-web', 'catalogit', 'artwork-archive', 'omeka', 'omeka-s', 'archivesspace', 'contentdm', 'tms'] },
	{ label: 'None of these', keys: ['other'] }
];

export const PROGRAMS: Program[] = [
	{
		key: 'pictures',
		label: 'A folder of pictures and no list',
		hint: 'Titles and captions typed in Lightroom or Photos are read too.',
		list: [],
		pictures: [
			'In Lightroom Classic, captions stay in Lightroom until you write them into the pictures. Select all the photographs, then choose **Metadata**, then **Save Metadata to Files**.',
			'In Photos on a Mac, select the pictures and choose **File**, then **Export**. In the options, tick **Title, Keywords, and Caption**. Leave **Location Information** off.',
			'From Google Photos, use Google Takeout. It puts a small .json file beside each picture with its description. Keep those files in the folder.',
			'Put all the pictures in one folder on this computer. Folders inside it are fine.'
		],
		sources: [
			['Adobe', 'https://helpx.adobe.com/lightroom-classic/desktop/organize-photos-in-lightroom-classic/metadata-basics-actions.html'],
			['Apple', 'https://support.apple.com/guide/photos/export-photos-videos-slideshows-and-memories-pht6e157c5f/mac'],
			['Google', 'https://support.google.com/photos/answer/3024190?hl=en']
		]
	},
	{
		key: 'paper',
		label: 'A list on paper or in Word',
		hint: 'Start from a sample sheet, or paste the list.',
		list: [
			'If the list is in Word or Google Docs, select the table or the list there, copy it, and paste it below. You can also choose the Word file itself, if it ends in .docx.',
			'If it is on paper, or in your head, download a sample sheet below. Open it in Excel or Google Sheets, type over the three examples, and use one row for each thing. Save it, and choose it here.'
		],
		pictures: [
			'Scan or photograph the things, and name each picture after the number in your sheet, such as 2024.1.jpg. If they already have names, type those in the File names column.',
			'Keep the pictures in one folder. You add them after the list is in.'
		],
		paste: true,
		sources: []
	},
	{
		key: 'excel',
		label: 'Excel or Google Sheets',
		list: [
			'In Excel, save the workbook as usual, so that its name ends in .xlsx. There is no need to change it to anything else.',
			'In Google Sheets, choose **File**, then **Download**, then **Microsoft Excel (.xlsx)**.',
			'If the workbook has several sheets, you choose which one here. Bring in the others afterwards, one at a time.'
		],
		pictures: [
			'Pictures placed inside a sheet do not come out with it. Find the picture files themselves and put them in one folder.',
			'Name each picture after the number in your sheet, or give the sheet a column with the file names.'
		],
		know: 'If you save as CSV from Excel, pick “CSV UTF-8”, which keeps accents. Excel in a web browser does not offer that, so use .xlsx there.',
		paste: true,
		sources: [
			['Microsoft', 'https://support.microsoft.com/en-us/excel/save-a-workbook-to-text-format-txt-or-csv'],
			['Microsoft, on Excel for the web', 'https://techcommunity.microsoft.com/blog/microsoft365insiderblog/export-to-csv-in-excel-for-the-web/4224007'],
			['Google', 'https://support.google.com/docs/answer/49114?hl=en']
		]
	},
	{
		key: 'airtable',
		label: 'Airtable',
		list: [
			'Open the base in a web browser on a computer, and go to a grid view that shows every record and every field. A filter or a hidden field leaves things out.',
			'Press the small arrow beside the name of the view, then **Download CSV**.',
			'Do the same for each table you want to bring in.'
		],
		pictures: [
			'The CSV holds only the names of the pictures, and links that stop working after a few hours.',
			'In the grid, select the cells that hold the pictures, right-click, and choose **Download all selected attachments**. It takes up to 1,000 at once.',
			'Keep the names they have. Storywell matches them to the names in the CSV.'
		],
		sources: [
			['Airtable, on views', 'https://support.airtable.com/articles/5189551686-getting-started-with-airtable-views'],
			['Airtable, on attachments', 'https://support.airtable.com/articles/9139007724-attachment-fields-in-airtable'],
			['Airtable, on links that end', 'https://support.airtable.com/articles/9671148410-airtable-attachment-url-behavior']
		]
	},
	{
		key: 'access',
		label: 'Microsoft Access',
		list: [
			'Open the database and select the table with your list, in the pane on the left.',
			'Open the **External Data** tab and, in the **Export** group, press **Excel**.',
			'Give the file a name, pick **Excel Workbook (.xlsx)**, and press **OK**.'
		],
		pictures: [
			'Access never puts pictures in the export. Look at how your database keeps them.',
			'If a field holds the name or the path of each picture, the pictures are in a folder of their own. Copy that folder.',
			'If the field shows a paper clip, open a record, double-click the paper clip, and press **Save All**. This is done one record at a time.',
			'If the pictures are inside an older kind of field, called OLE Object, ask whoever looks after the database for help. We found no simple way to take out many at once.'
		],
		sources: [
			['Microsoft, on exporting', 'https://support.microsoft.com/en-us/access/export-data-to-excel'],
			['Microsoft, on attachments', 'https://support.microsoft.com/en-us/access/attach-files-and-graphics-to-the-records-in-your-database']
		]
	},
	{
		key: 'filemaker',
		label: 'FileMaker',
		list: [
			'Open the database on a computer and show all the records you want.',
			'Choose **File**, then **Export Records**. Give the file a name, and choose **Excel Workbooks (.xlsx)** as the type.',
			'In **Specify Field Order for Export**, choose **Current Table** to see every field. Move over the ones you want, and press **Export**.'
		],
		pictures: [
			'For a few pictures, click the picture in a record and choose **Edit**, then **Export Field Contents**. Name each file after the number of the record.',
			'For many, somebody has to write a short script in FileMaker that goes through the records and saves each picture. The maker’s help has an example. If a person built the database for you, ask them.'
		],
		sources: [
			['Claris, on exporting', 'https://help.claris.com/en/pro-help/content/exporting-data.html'],
			['Claris, on pictures', 'https://help.claris.com/en/pro-help/content/exporting-field-contents.html'],
			['Claris, an example script', 'https://help.claris.com/en/pro-help/content/script-examples.html']
		]
	},
	{
		key: 'pastperfect',
		label: 'PastPerfect 5',
		hint: 'The program on your own computer.',
		list: [
			'On the Main Menu, press **Utilities**, then **Export**.',
			'Under **Export Data from this Table**, choose **Objects**. Photos, Archives and Library are separate, so repeat these steps for each one you use.',
			'For **Fields to Export** choose **All**, and for **Records to Export** choose **All**.',
			'For **Output File Type** choose **Excel/HTML**. Do not choose Excel 2 or Excel 5, because they cut every long description after 254 letters.',
			'Press **Export Now**. The file goes in the folder c:\\pp5reports unless you chose another. Its name ends in .htm, and you can choose it here as it is.',
			'Compare the number of records with the number PastPerfect shows, in case some were left behind.'
		],
		pictures: [
			'The pictures are usually in the folder c:\\pp5\\images, in folders called 001, 002 and so on. If several computers share PastPerfect, look on the one that holds the data. Copy the whole Images folder.',
			'Leave the names as they are. The column IMAGEFILE holds the name of each first picture, and Storywell finds the others, which end in -2, -3 and so on.'
		],
		know: 'The export is part of PastPerfect 5, and we found no charge for it in their help pages.',
		sources: [
			['PastPerfect, on exporting', 'https://museumsoftware.com/WebHelp/Chapters/PP5-25e.htm'],
			['PastPerfect, common questions', 'https://pastperfect.zendesk.com/hc/en-us/articles/360023357934-How-do-I-export-data-from-PastPerfect'],
			['PastPerfect, on pictures', 'https://pastperfect.zendesk.com/hc/en-us/articles/360023439353-How-do-I-attach-an-image-to-a-record']
		]
	},
	{
		key: 'pastperfect-web',
		label: 'PastPerfect Web Edition',
		hint: 'The one you open in a web browser.',
		list: [
			'Go to **Catalogs** and make a filter that finds everything you want to bring in.',
			'Open **Options**, and move each field you want from **Available Fields** to **Included Fields**. Fields that you do not move are left out of the file.',
			'Press **Apply**, then **Export to CSV**.'
		],
		pictures: [
			'For a few pictures, open **Image Management**, then **Download Image** for each one.',
			'We found no way in their help pages to download all the pictures at once. Ask PastPerfect’s support for a copy of them, at support@museumsoftware.com or 1-800-562-6080.'
		],
		know: 'You can make the list yourself. For many pictures you will need PastPerfect’s help, so ask early.',
		sources: [
			['PastPerfect, on exporting', 'https://pastperfect.zendesk.com/hc/en-us/articles/34544288278167-How-do-I-export-data-from-Web-Edition'],
			['PastPerfect, on pictures', 'https://museumsoftware.com/we/Collections_ImageManagement.html']
		]
	},
	{
		key: 'catalogit',
		label: 'CatalogIt',
		list: [
			'Go to **All Entries**, open the **Actions Menu**, and choose **Export**.',
			'For the properties choose **All**, and for the file type choose **CSV**. Where it asks about details that repeat, choose **All Data**.',
			'For **Media to Include** choose **All**, and for **Basename Prefix** choose **Entry/Object ID**, so that each picture is named after its object.',
			'Press **Export**. An email brings you a CSV file and a ZIP file with the pictures.'
		],
		pictures: ['Choose the CSV and the ZIP here together. There is no need to unzip it.'],
		know: 'Export while your subscription is running. An account that has ended can be read but not exported until you subscribe again.',
		sources: [
			['CatalogIt, on exporting', 'https://support.catalogit.app/basic-features/exporting-data-images-and-files'],
			['CatalogIt, common questions', 'https://support.catalogit.app/faq']
		]
	},
	{
		key: 'artwork-archive',
		label: 'Artwork Archive',
		list: [
			'Go to **Artwork**, then **Pieces**, and press **New Report**.',
			'Choose **Export to CSV**. The file downloads, and it is also kept under **Reports/Docs**.'
		],
		pictures: [
			'The file holds a web address for each picture, and not the pictures.',
			'If you still have your own folder of pictures, use that. Storywell matches them by name, so check that the names are the ones you uploaded.',
			'If not, open each piece, find **Original Image Files**, press **Actions**, then **Download**. For many pieces, ask their support whether they can send all of them, at info@artworkarchive.com.'
		],
		know: 'Every plan can export the list.',
		sources: [
			['Artwork Archive, on exporting', 'https://help.artworkarchive.com/en/articles/7866188-how-to-export-your-collection-data-to-csv-or-xls'],
			['Artwork Archive, on pictures', 'https://help.artworkarchive.com/en/articles/426814-how-to-download-and-share-your-original-artwork-image-files']
		]
	},
	{
		key: 'omeka',
		label: 'Omeka Classic',
		hint: 'The older Omeka, and Omeka.net.',
		list: [
			'If your site has the plugin called Exports, open **Exports**, then **Create an Export**. For the record type choose **Item**, and for the format choose **CSV**. You can choose the ZIP file here as it is.',
			'If it does not, open the page of your site that lists all the items. Its address ends in items/browse. Add ?output=omeka-xml to the end, press Enter, and save the page as a file. This holds only what the public can see, and one page of items at a time. For the next page, add &page=2.'
		],
		pictures: [
			'The original pictures are on the web server, in the folder files/original. Ask whoever looks after the website for a copy of that folder.',
			'Omeka gives those files new names. A list made with ?output=omeka-xml holds the new names, so the pictures match by themselves.'
		],
		sources: [
			['Omeka, on addresses that give data', 'https://omeka.org/classic/docs/Technical/Output_Formats/'],
			['Omeka, on the Exports plugin', 'https://omeka.org/classic/docs/Plugins/Exports/']
		]
	},
	{
		key: 'omeka-s',
		label: 'Omeka S',
		list: [
			'If your site has the module called Bulk Export, use it to save the items as **CSV**. The module called CSV Import only brings things in.',
			'If it does not, open the address of your site with /api/items?per_page=100 at the end, and save the page as a file. For the next hundred, add &page=2. This holds only what the public can see.'
		],
		pictures: ['Bulk Export can also make a ZIP of the original files. Without it, ask whoever looks after the website for a copy of the folder called files/original.'],
		know: 'Bulk Export is free, and somebody who looks after the website has to add it.',
		sources: [
			['Omeka, on Bulk Export', 'https://omeka.org/s/modules/BulkExport/'],
			['Omeka, on addresses that give data', 'https://omeka.org/s/docs/developer/api/rest_api/']
		]
	},
	{
		key: 'archivesspace',
		label: 'ArchivesSpace',
		list: [
			'Open the resource in the staff pages, and press **Export**.',
			'Point at **Download EAD**. Tick **Include DAO tags**, so that links to scans come too. Either kind of EAD can be read here.',
			'Leave **Include unpublished** off unless you want the notes that your staff keep to themselves.',
			'Press **Download EAD**, and choose the .xml file here. Series become series, and what they hold becomes items.'
		],
		pictures: ['ArchivesSpace keeps only the address of each scan. Copy the scans from wherever those addresses point, such as a shared drive, into one folder.'],
		sources: [
			['Atlas Systems, on exporting EAD', 'https://docs.atlas-sys.com/archivesspace/importing-and-exporting/export-ead'],
			['University of Florida, on ArchivesSpace', 'https://guides.uflib.ufl.edu/c.php?g=419550&p=5871966']
		]
	},
	{
		key: 'contentdm',
		label: 'CONTENTdm',
		list: [
			'In CONTENTdm Administration, open the **collections** tab and press **export**.',
			'Choose **Tab-delimited**, and tick **Return field names in first record**.',
			'Press **Next**, then right-click the link to the file and save it. Its name ends in .txt, and you can choose it here as it is.'
		],
		pictures: [
			'The export has no pictures in it. Ask OCLC Support for a copy of the collection. They give it with the pictures.',
			'If you still have the original scans, use those, and check that their names match a column in the file.'
		],
		know: 'For the pictures you need OCLC’s help, so ask early.',
		sources: [
			['OCLC, on exporting', 'https://help.oclc.org/Metadata_Services/CONTENTdm_classic_version/CONTENTdm_Administration/Collection_administration/090Export_metadata'],
			['OCLC, on pictures', 'https://help.oclc.org/Metadata_Services/CONTENTdm/Troubleshooting/Export_does_not_contain_images']
		]
	},
	{
		key: 'tms',
		label: 'TMS or eMuseum',
		hint: 'Also called The Museum System, or TMS Collections.',
		list: [
			'In TMS Collections, find the objects, show them as a list, and press **Download** for an Excel file.',
			'In the older TMS on a computer, show the **List View**, right-click it, and choose **Export**, then **Excel**, then **All Rows**.',
			'Only the columns in that list view are exported. If the file name of the picture is not one of them, ask whoever looks after TMS to add it.',
			'With only eMuseum, open the page of your site that lists the objects, put /json at the end of its address, and save the page as a file. It gives 100 at a time. For the next hundred, add ?page=2.'
		],
		pictures: ['In TMS Collections, put the pictures in a **Media Working List**, select them, and press **Download**. For a whole collection, ask whoever looks after TMS, or Gallery Systems.'],
		know: 'What you can export depends on what your account is allowed to do.',
		sources: [
			['Help for TMS Collections, kept by the University of Tübingen', 'https://www.unimuseum.uni-tuebingen.de/fileadmin/content/Intranet/TMSCollectionsHelp_v1_noConfig.pdf'],
			['Gallery Systems, on eMuseum', 'https://help.gallerysystems.com/emuseum/emuseum-api'],
			['Williams College Museum of Art, on the older TMS', 'https://medium.com/wcma-digital/open-data-from-tms-for-all-5c68b5adcad6']
		]
	},
	{
		key: 'other',
		label: 'Something else',
		hint: 'Or a file you already have.',
		list: [
			'Look in your program for a menu called Export, Reports, Download or Save As. Excel (.xlsx) or CSV is best.',
			'These can be read too: a web page with a table, a Word file, a DBF database table with its .dbt or .fpt file, JSON, and the XML files that libraries and archives use, which are Dublin Core, OAI-PMH, MARCXML and EAD.',
			'If the program has no export, ask its maker for a copy of your records as a spreadsheet. They are your records.'
		],
		pictures: ['Put the pictures in one folder. Name each after the number in your list, or give the list a column with the file names.'],
		paste: true,
		sources: []
	}
];

export const programFor = (key: string | null | undefined): Program | undefined => PROGRAMS.find((program) => program.key === key);
