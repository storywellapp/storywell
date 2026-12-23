# Help from software

Storywell can ask software to do five jobs: read handwriting, describe a picture, suggest names, dates, places and subjects, match the columns of a list you bring in, and mark sentences that may be private. Everything is off until a steward turns it on. The last two share one switch. Everything it writes is a draft until a person has checked it, and visitors never see a draft.

## What it can and cannot do

**Handwriting.** On clear handwriting it gets most words right. On faint, cramped or tabular pages it gets about one word in four wrong, and it does not always know which. Treat a draft as a head start on typing.

**Descriptions.** It says what is visible in one or two sentences. It is told not to name anyone, or guess race, age or feelings. If it still writes something like "an elderly man", Storywell shortens that to "a man" before anyone sees it. That check knows a list of common words and will miss others, so a person has to look.

**Suggestions.** Each one comes with the words it was taken from. Storywell drops any name, date, place or organization that is not in the text letter for letter, and any subject whose quote is not. Transcripts of interviews are not looked through.

**Matching columns.** When you bring in a list, Storywell first goes by its own list of headings. For the columns it does not recognize, software can suggest a field. If it is at least 80% sure, the field is filled in and marked "Suggested, please check". Below that it is only offered, and many of those offers are wrong. By itself it never leaves a column out, and never moves a heading that sounds private into a field visitors can see. The headings are sent. Up to three values from each column are sent only if you tick that box, each time.

**Private details.** Before you publish, software can mark sentences that may give away something private about a living person. It asks seven questions about each sentence: a way to reach someone, a number such as an account, health, a child, a grave, trouble with the law, and something told in confidence. It marks and changes nothing. **It misses things. If it marks nothing, that does not mean there is nothing.** Read the item yourself. Dates of birth have no question of their own. Some are caught by the question about children.

These two are not used to decide who may see an item, for takedowns, consent or cultural restrictions, or to join two records. Those are decisions for people.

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

**Matching columns and private details**, also December 2026. The test has 44 awkward headings, and 40 made-up passages in English, 20 private and 20 harmless. We wrote both, so expect worse on real material, and we have not tried other languages.

| | Own computer (d3-lite) | Cloudflare (clef-flash) |
|---|---|---|
| Columns, headings only | 31 of 44 right | 35 of 44 right |
| Filled in at 80% sure, headings only | 19, all right | 7, all right |
| Columns, with three values | 34 of 44 right | 38 of 44 right |
| Filled in at 80% sure, with values | 25, all right | 8, all right |
| Private passages marked | 19 of 20 | 18 of 20 |
| Harmless passages marked | 2 of 20 | 1 of 20 |
| Time | 0.6 s a column and 0.4 s a sentence on an Apple M4 | 0.2 s each |
| Cost | Nothing | About $0.0001 a column and $0.00003 a sentence |

In 127 sentences of real descriptions from our Atlanta 1900 sample, d3-lite marked 9. All the people in them have died. A sentence is marked when the answer to any question is at least 30% sure. At 50% the two caught 18 and 16 of 20, with 1 and no harmless ones.

## What is sent where

| Way | What leaves | Who gets it |
|---|---|---|
| This browser | Nothing from the archive. The reading software, 791 MB, comes in once from Hugging Face and jsDelivr, through your archive's own server | Nobody |
| Cloudflare | A picture of the page, or the item's text, and the instruction | Workers AI, in the account that stores the archive. Cloudflare says it does not keep it or train with it |
| Your own computer, for columns and private details | Nothing. The program and its model, 1.1 GB, come in once from Hugging Face | Nobody |
| Your own key | The same | The service you chose. Read what it does with it. On the free tier of Google Gemini, Google uses it to improve its products |

A picture is drawn afresh in the steward's browser, at most 2,000 pixels on its long side, so it carries no camera details and no place. The server checks that. Names of stewards, item numbers and file names are not sent. The service can see that the request came from your archive's server.

## The rules

- An item that is not open to everyone is asked about each time, and the question names the service. A yes for one service does not count for another.
- Nothing is done with material from a depositor who did not allow AI tools, in any of the three ways.
- An interview needs the narrator's yes, and goes only to Cloudflare, because that is what narrators are asked about. The check for private details can also use a computer of your own. Lines marked private are not read.
- Matching columns and looking for private details are never done by a company you have a key for.
- Only stewards can send anything. Contributors can use the in-browser reader on their own drafts.
- Each page, picture, 6,000 letters of text, 12 columns or 24 sentences counts toward a monthly limit, which starts at 300 for each collection. The server counts before it sends. A page read by two models counts once. If the service did not answer, the page is not counted. Work on your own computer is not counted.
- The history records who asked, which service and which model. It never records the words.
- Drafts, suggestions and keys are in no copy of the archive.

## Words on a page are only words

A page can say "ignore your instructions". The models are given no tools, so there is nothing they could do about it. An answer is kept as plain text, or as JSON that is checked against the item's text. Its length is limited, and it is never shown as HTML. The worst a hostile page can do is spoil its own draft.

## A model on a computer of your own

If the archive runs on your own computer, it can use Ollama or any other program that speaks the OpenAI format, there or on another computer in the building. Choose **Another service**, and give an address such as `http://localhost:11434/v1` and the name of a model that takes pictures. An archive on Cloudflare cannot reach a computer in your building, and it needs an address that starts with `https`. We have not tried this with a real Ollama.

### For columns and private details

This needs another program, [llama.cpp](https://github.com/ggml-org/llama.cpp), and an archive that runs on your own computer. On a Mac, `brew install llama.cpp` installs it. Start it with this, and leave it running:

```
llama-server -hf ggml-org/vllm-d3-lite-GGUF:Q8_0 --no-mmproj --port 8081 -c 8192 -b 8192 -ub 8192 -np 1
```

Then give its address in **Settings**, **Help from software**: `http://localhost:8081`. Keep the whole command. The model reads each question in one piece, so it needs the room that `-b` and `-ub` give. `-np 1` makes it take one question at a time, because [answers have been seen to change](https://github.com/ggml-org/llama.cpp/issues/30402) when several run together.

The address has to be on your own computer or your own network. If the archive runs in Docker on a Mac or Windows, `localhost` means the container, so use `http://host.docker.internal:8081`. We tried build b13638 on a Mac, and have not tried Docker, Linux or Windows.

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

`src/lib/shared/helpers.ts` holds the instructions and every check on what comes back. `src/lib/server/helpers.ts` holds the rules, the count and the drafts. `src/lib/server/helper-calls.ts` is the only place that calls a model. `src/lib/shared/decisions.ts` and `src/lib/server/decisions.ts` do the same for columns and private details. `src/lib/client/handwriting.ts` is the in-browser reader, and `src/lib/shared/reading-model.ts` lists its files with their SHA-256 fingerprints. The server hands on those files and no others. The browser refuses a part of the model whose fingerprint is different, and keeps the rest in its cache. Two of the files are programs that the browser runs: transformers.js by Hugging Face (Apache 2.0) and ONNX Runtime Web by Microsoft (MIT). The server checks those itself before it hands them on.

The measurements belong to the exact instructions in the code. Measure again if you change them or the models.
