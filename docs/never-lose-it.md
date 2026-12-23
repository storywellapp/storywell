# Never losing your archive

Archives are rarely lost in a fire. They are lost when the one person who knew the password moves away, when the credit card that pays for the account expires, or when a company closes. This page is about those days. It covers what Storywell does by itself, what to do this week, and what to do if it has already happened.

Everything here is in the Desk under **Safekeeping**, which shows what is done and what is not.

## This week, in about an hour

1. **Have two stewards who can sign in**, each with a second passkey or a printed recovery code.
2. **Make a copy** and put it on a drive.
3. **Turn on the nightly second copy** at another company.
4. **Print the safe key** and lock it away.
5. **Fill in the accounts sheet**, print it, and keep it with the safe key.
6. **Add the reminders** to a calendar more than one person sees.

With those six in place, no single person, company or computer can take the archive with it.

## Making a copy

Press **Save it to a folder or a drive**, choose a USB drive or a folder that Google Drive or Dropbox keeps in step, and wait. The next time, choose the same folder, and only what is new is copied. This works in Chrome and Edge on a computer. Other browsers save ZIP files.

The copy is an ordinary folder:

| | |
|---|---|
| `START-HERE.html` | Double-click it, and the whole archive opens in a browser, in your own colors and typefaces: search, pictures, players with transcripts, exhibits, tours and a map. It needs no internet, no password and no Storywell |
| `data/files` | Every file with the name it arrived with, in a folder for each item |
| `data/catalog` | Everything written about them, as spreadsheets. Also Dublin Core and EAD, which other archives can read |
| `data/text` | Transcripts and page text, as plain text |
| `manifest-sha256.txt` | A fingerprint for each file, so that anyone can prove nothing has changed |

It follows [BagIt](https://www.rfc-editor.org/rfc/rfc8493), a format the Library of Congress helped to make for handing collections over.

**It includes private material**, such as closed items, private parts of interviews and the original recordings. Keep it as carefully as the originals. Contact details of depositors and narrators are left out.

### A copy for visitors

Choose **Only what visitors can see** to get a small website in a folder. It holds what is public and nothing else. Hand it out on a drive, or put it on any web host as a plain website that will go on working without Storywell.

### Checking a copy

Drives wear out quietly. **Check a copy** reads every file again and compares it with the fingerprint from the day the copy was made. Your browser does this, and nothing is sent anywhere.

## The nightly second copy

Storywell can keep the same folder at a second company, such as Backblaze, Wasabi or Amazon, and bring it up to date every night. You open that account yourself, so it is yours. **Safekeeping** has the steps for each company. Pay with a different card from the one Cloudflare has, if you can.

Every file is checked when it arrives, and a few are read back every night to be sure they can be. A file you delete for good is removed there 30 days later. The catalog is also kept once for each month.

If something goes wrong, Safekeeping says so in plain words.

## The safe key

The safe key is a code on a sheet of paper. It belongs to your organization and not to any person. If everyone who could sign in has gone, whoever has the sheet can become a steward.

- They open your archive’s sign-in page, choose **Get back in**, type the code and make a passkey.
- Then they wait three days. During those days every steward sees a notice in the Desk, and any of them can say no. A stolen sheet opens nothing while somebody is still there.
- If the archive's owner made it and chose so, it also hands over the installation.

A safe key works once. It ends when the steward who made it leaves, and Safekeeping then asks for a new one.

## The accounts behind the archive

Your archive needs an account where it runs, a web address that is renewed each year, and a card that pays. The accounts sheet says who holds each one. It has no passwords on it, and a copy of it goes into every full copy you make.

Open each account with an address the organization owns, such as `archive@yourmuseum.org`. An intern's own address leaves with the intern.

## If the person who set it up has gone

Find the line that fits.

**Someone can still sign in.** You are fine. Open Safekeeping and do the six things above. Remove the person who left under **People**. If they were the owner, ask them to pass that on, or use the next line but one.

**Nobody can sign in, and you have the safe key.** Open the archive, choose **Get back in**, and type it.

**Nobody can sign in, and you can open the account where it runs.** Someone comfortable with a terminal can [make a link](install.md#if-you-lose-access) that lets you in. On [a server of your own](self-hosting.md#if-everyone-is-locked-out) it is one command.

**You cannot open the account where it runs.** Try to reset its password. The reset goes to the email address the account was opened with, so if your organization owns that domain, whoever runs your email can open that mailbox again. If the card is still being charged, the bank statement shows which company to write to.

**The archive is gone, and you have a copy.** Open `START-HERE.html` in the copy to see everything at once. Then put it back online:

1. Set up a new Storywell, on [Cloudflare](install.md) or [anywhere else](self-hosting.md).
2. On its first page, choose **I have a copy of an archive**.
3. Choose the folder or the ZIP files. It checks each file, and picks up where it stopped if the connection drops.

Items come back with their numbers, exhibits, transcripts and history, and with the same rules about who can see what. Invite your stewards again. If the new archive has the old web address, old links and signs with QR codes work again.

**The archive is gone, and the copy is at the second company.** Sign in there and download the folder. It is the same copy.

**You are not sure what you have.** Look for a folder with `START-HERE.html` in it on drives and in shared folders. Write to [hello@storywell.app](mailto:hello@storywell.app). We cannot see into your accounts, and we can help you work out what is where.

## What Storywell does by itself

- Takes a fingerprint of each file when it arrives, and never changes the original. Smaller pictures for the web, and copies with private parts silenced, are separate files.
- Reads some of the files again every day, from beginning to end, and compares. Over time that covers all of them.
- Keeps every change in a history that shows if anyone altered it.
- Keeps deleted things for a while: taking an item down hides it at once and deletes nothing.

Archivists call this work digital preservation. The [National Digital Stewardship Alliance](https://ndsa.org/publications/levels-of-digital-preservation/) describes it in levels, beginning with two complete copies in two places and a fingerprint for each file. The six things at the top of this page are how a small group gets there.

## Leaving Storywell

A copy needs nothing from us. The files are ordinary files, and the catalog opens in Excel. For another archive program, use `dublin-core.csv` or `guide-ead.xml` in `data/catalog`. When you have checked your copy, delete the archive where it ran and close the account.
