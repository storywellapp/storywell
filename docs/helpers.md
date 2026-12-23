# Help from software

Storywell can ask software to do three jobs: read handwriting, describe a picture, and suggest names, dates, places and subjects. Everything is off until a steward turns it on, job by job. Everything it writes is a draft until a person has checked it, and visitors never see a draft.

## What it can and cannot do

**Handwriting.** On clear handwriting it gets most words right. On faint, cramped or tabular pages it gets about one word in four wrong, and it does not always know which. Treat a draft as a head start on typing.

**Descriptions.** It says what is visible in one or two sentences. It is told not to name anyone, or guess race, age or feelings. If it still writes something like "an elderly man", Storywell shortens that to "a man" before anyone sees it. That check knows a list of common words and will miss others, so a person has to look.

**Suggestions.** Each one comes with the words it was taken from. Storywell drops any name, date, place or organization that is not in the text letter for letter, and any subject whose quote is not. Transcripts of interviews are not looked through.

## What we measured

In December 2026, on seven public-domain pages from 1873 to 1935, 1,266 words in all. This is a small test. Your pages will differ.

| Who reads | How it did | Time for a page | Cost of a page |
|---|---|---|---|
| This browser (LightOnOCR-3-1B) | 3 to 4 letters in 100 wrong on clear pages, 19 in 100 on the hardest | 9 to 14 seconds on an Apple M4, in Chromium | Nothing |
| Cloudflare (Inkling 2 Small) | 136 of 1,266 words wrong | A few seconds | About $0.0009 |
| Cloudflare, second reader (DeepSeek V4.1 Flash) | About the same | 2 to 8 seconds | About $0.0008 |

**The reader in the browser takes no instructions.** It runs the lines of a page together, and it can correct the writer's spelling. In one letter it turned "recieve" into "receive". The other readers are told to keep the spelling as it is.

**Two readers.** Through a service, two models read each page if a second one is set, and Storywell marks the words where they differ. In the test the marks caught 82 of the 136 wrong words, and also marked 63 words that were right. So about four wrong words in ten had no mark.

**Services with your own key** were not measured. Their prices are worked out from their price lists: about $0.0005 a page for `claude-haiku-5-5` and `gpt-6-luna`, and $0.0015 for `gemini-3.5-flash-lite`. Larger models cost more: about $0.021 for `claude-opus-5-6`, $0.01 for `gpt-6.2-sol`, and $0.005 for `gemini-4-hydrogen`.

## What is sent where

| Way | What leaves | Who gets it |
|---|---|---|
| This browser | Nothing from the archive. The reading software, 791 MB, comes in once from Hugging Face and jsDelivr, through your archive's own server | Nobody |
| Cloudflare | A picture of the page, or the item's text, and the instruction | Workers AI, in the account that stores the archive. Cloudflare says it does not keep it or train with it |
| Your own key | The same | The service you chose. Read what it does with it. On the free tier of Google Gemini, Google uses it to improve its products |

A picture is drawn afresh in the steward's browser, at most 2,000 pixels on its long side, so it carries no camera details and no place. The server checks that. Names of stewards, item numbers and file names are not sent. The service can see that the request came from your archive's server.

## The rules

- An item that is not open to everyone is asked about each time, and the question names the service. A yes for one service does not count for another.
- Nothing is done with material from a depositor who did not allow AI tools, in any of the three ways.
- An interview needs the narrator's yes, and goes only to Cloudflare, because that is what narrators are asked about.
- Only stewards can send anything. Contributors can use the in-browser reader on their own drafts.
- Each page, picture, or 6,000 letters of text counts toward a monthly limit, which starts at 300 for each collection. The server counts before it sends. A page read by two models counts once. If the service did not answer, the page is not counted.
- The history records who asked, which service and which model. It never records the words.
- Drafts, suggestions and keys are in no copy of the archive.

## Words on a page are only words

A page can say "ignore your instructions". The models are given no tools, so there is nothing they could do about it. An answer is kept as plain text, or as JSON that is checked against the item's text. Its length is limited, and it is never shown as HTML. The worst a hostile page can do is spoil its own draft.

## A model on a computer of your own

If the archive runs on your own computer, it can use Ollama or any other program that speaks the OpenAI format, there or on another computer in the building. Choose **Another service**, and give an address such as `http://localhost:11434/v1` and the name of a model that takes pictures. An archive on Cloudflare cannot reach a computer in your building, and it needs an address that starts with `https`. We have not tried this with a real Ollama.

## Search by meaning

This is a separate switch, for the whole archive, and only its owner can turn it on. It writes nothing. It chooses records that seem to be about what somebody typed, and lists them under the word search as “Close in meaning”.

| Where the archive runs | What leaves | Who gets it |
|---|---|---|
| Cloudflare | The words of public records, public pages and open transcript lines, small copies of public photographs with no description, and what people search for | Workers AI, in the account that stores the archive |
| A computer of your own | Nothing. The software, 222 MB, comes in once from Hugging Face and jsDelivr | Nobody |

**What we measured**, in December 2026, with the same 30 invented English sentences and 26 questions in both places:

| Where | Right one first | In the first three | Time |
|---|---|---|---|
| Cloudflare | 19 of 26 | 22 of 26 | 0.4 seconds for all 56 texts in one go |
| An Apple M4 | 18 of 26 | 21 of 26 | about a seventh of a second for a question |

All ten English questions had the right sentence first in the earlier round. The questions in Amharic, Swahili and Yoruba, one each, failed. Of 16 searches for pictures without a description, at Cloudflare, 13 had the right picture first and all 16 had it in the first three. Pictures are not read on a computer of your own.

Reading costs $0.0017 for a million tokens, and a token is about three quarters of an English word. That is 154 of the 10,000 neurons Cloudflare gives away each day. At most 10,000 texts are read in a day there, because its free plan also limits how much a database may write.

## For developers

`src/lib/shared/helpers.ts` holds the instructions and every check on what comes back. `src/lib/server/helpers.ts` holds the rules, the count and the drafts. `src/lib/server/helper-calls.ts` is the only place that calls a model. `src/lib/client/handwriting.ts` is the in-browser reader, and `src/lib/shared/reading-model.ts` lists its files with their SHA-256 fingerprints. The server hands on those files and no others. The browser refuses a part of the model whose fingerprint is different, and keeps the rest in its cache. Two of the files are programs that the browser runs: transformers.js by Hugging Face (Apache 2.0) and ONNX Runtime Web by Microsoft (MIT). The server checks those itself before it hands them on.

The measurements belong to the exact instructions in the code. Measure again if you change them or the models.
