# Words on the screen, in other languages

The pages that visitors, givers and people being interviewed see can be read in other languages. The Desk is in English.

The English sentence is the key. The code stays readable, and a sentence that has no translation yet shows in English.

| File | What it does |
|---|---|
| `say.ts` | The translator: `t('…')`, `t.n(count, '{n} item', '{n} items')`, dates and numbers through `t.lang` |
| `T.svelte` | A sentence with a link or bold words in it |
| `languages.ts` | The names of the languages, which ones have a file (`WRITTEN`), and which one a visitor gets |
| `context.ts` | Gives every component the language of the page |
| `load.ts` | Fetches one language's file, and no other |
| `words/` | One file for each language: Spanish, French, Haitian Creole, Portuguese, Vietnamese, Korean, Simplified Chinese and Amharic |

## In the code

```svelte
const t = translator();

{t('Published {date}', { date })}
{t.n(items, '{n} item', '{n} items')}
<T of="Read <a>the rules</a> first.">{#snippet a(words)}<a href="/rules">{words}</a>{/snippet}</T>
```

- Translate whole sentences. Never put one together from pieces, because other languages have another order.
- Never keep a translator outside a request. One copy of the program answers many people at once.
- On the server, mark an error with `phrase('…')` and let the page show it with `t(form.problem)`. The database and the history stay in English.
- `both` on `<T>` puts the English under the translation until a person has read it. Every sentence about consent, rights and removal has it.
- Put `lang={t.own()}` on words the archive wrote, or `t.own(item.language)` for a record, so that a screen reader pronounces them properly.

## Adding a language

1. `node scripts/words.mjs new fr` writes `words/fr.json` with every sentence and nothing beside it.
2. Fill it in. Keep `{names}` and `<tags>` exactly as they are. You may move them. A sentence that changes with a number has an entry for each form the language uses. `one` may leave `{n}` out.
3. Add the language to `WRITTEN` in `languages.ts`, and to the two lists of names if it is not there.
4. `node scripts/words.mjs` shows what is missing. `npm test` fails until nothing is.

Later, when sentences in the code have changed, the same `new fr` adds the new ones as empty entries, takes out the old ones, and keeps the rest.

## How the words should sound

Write for a retired schoolteacher on a phone. Short and plain, the polite form of address, no exclamation marks, no words from computing where an everyday one will do. Nothing "says" or "knows" anything unless it is a person.

These words need a decision in every language. This is what Spanish does, and why. The other languages have their tables in [choices.md](choices.md), with the sentences somebody should check.

| English | Spanish | Why |
|---|---|---|
| steward | responsable, los responsables, una persona responsable | The person answers for the collection. "Custodio" sounds like a guard and "administrador" like a computer account. It is the same for a man and a woman. |
| narrator | persona entrevistada | "Narrador" is somebody who reads a story aloud. This is somebody who told their own. |
| interviewer | "Entrevista hecha por" | A label that fits anybody. |
| to deposit, to give | enviar, entregar | "Depósito" is money in a bank, and "donar" gives away ownership, which nobody is asked to do here. |
| archive | archivo | |
| file | archivo digital, or what it is: foto, grabación | "Archivo" is also a computer file. Where both could be meant, the file gets the longer name. Buttons such as "Elegir archivos" are clear as they are. |
| item | pieza | Fits a letter, a photograph and a recording. "Artículo" is something in a shop. |
| record (the page about an item) | ficha | What a library or museum calls it. |
| records (old papers) | documentos | |
| finding | hallazgo | |
| exhibit | exposición | |
| story | relato | "Historia" is also history, which is all around it. |
| tour, walking tour | recorrido, recorrido a pie | |
| finding aid, guide | guía | |
| to withdraw | retirar | What the giver or the person interviewed does. "Borrar" would promise more than happens. |
| passkey | llave de acceso | The name on phones sold in Latin America. |
| recovery code | código de recuperación | |
| safe key | clave de resguardo | Must not look like "llave de acceso", because it is a sheet of paper for the organization. |
| software, a computer program | un programa, un programa de computadora | |
| circle | círculo | |
| Desk | Escritorio | |
| gathering | encuentro | Covers a meeting, a study circle and a work day. "Reunión" is kept for "Meeting". |
| guest | por invitación, con invitación | The guest is an organization, and "invitado" is masculine. |
| note | nota | |
| cover | recuadro; the button is "Tapar caras" | "Cubierta" and "tapa" are lids or book covers. |
| program | programa | Also the glossary's word for software. The sentences around it make it clear. |
| outreach | acercamiento a la comunidad | "Alcance" is a copy of the English. |
| work day | jornada de trabajo | |
| group | grupo | |
| take back | retirar | Same word as "withdraw". "Borrar" stays for delete. |
| question, on the "Use" pages | solicitud | It is a request for permission. |

Sentences somebody should check in Spanish, about gatherings, permission and use:

1. "Las copias que otras personas hicieron mientras era público no se pueden retirar." (cannot be called back) It must be clear that those copies stay out there.
2. "Usted eligió quién puede verlo:" (You said it may be seen by:) Turned around so that each of the three answers can follow it.
3. "El archivo lo muestra aquí, en este contexto, en virtud de una excepción de la ley de derechos de autor, como el uso legítimo (“fair use”)." Legal wording. The English term is kept beside it.
4. "Dibuje un recuadro sobre cada cara, etiqueta con nombre o placa de vehículo." "Recuadro" can also mean only the outline. The box is solid. "Placa" is "matrícula" or "patente" in some countries.
5. "Acción o manifestación" (Action or rally) "Manifestación" is closer to a demonstration than to a rally.

Spanish is for readers in Atlanta from many countries: "usted", "computadora", "teléfono", no words that belong to one country. Dates and numbers are written as Spanish readers in the United States meet them.
