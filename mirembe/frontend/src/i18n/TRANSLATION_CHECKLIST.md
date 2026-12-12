# Translation checklist

English (`en`) is the only complete, verified catalogue. Luganda (`lg`), Runyankole (`nyn`), Ateso (`teo`), Acholi (`ach`) and Swahili (`sw`) are wired in and fall back to English. Do not mark a language complete until a person who is qualified in that language has reviewed every entry, especially child protection, healthcare, rehabilitation, counselling, consent and emergency assistance.

## How to add a translation

1. Copy the English key into `src/i18n/locales/<code>/<namespace>.json`. Create the file if it does not exist. The app loads every JSON file in that folder; no other code change is required.
2. Set the value to the reviewed translation. Leave a key out rather than guessing. Missing keys stay in English.
3. Do not translate names, reference numbers, district names, status codes or API values.
4. Set `complete: true` for that language in `src/i18n/languages.ts` only after every namespace below is reviewed.

## Namespaces

- [ ] common — buttons, language switcher, shared notices
- [ ] navigation — sidebar and role labels
- [ ] public — public header and footer links
- [ ] status — status labels shown on badges
- [ ] categories — support category names
- [ ] forms — validation sentences
- [ ] errors — shared error sentences
- [ ] phrases — extra sentences that should override the English text

Shared controls (buttons, field labels, placeholders, page titles, empty states, menus and toasts) look up these catalogues. Text that is not in a catalogue stays in English.

## Still English until a catalogue entry exists

Page paragraphs, table column headings written in a page, and API error sentences that are not listed in `errors.json`. Add the exact English sentence as a key in the matching namespace.

## Database text

Reports, applications and organisation descriptions keep the words the author wrote. A human translation may be stored beside the original. It must not replace the original, and it is never marked as a machine translation of record.
