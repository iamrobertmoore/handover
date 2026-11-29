# Handover: measurements

I'm a landlord. I measured each model step on clerk reports from my own flat before building on it, with the answer key written
before any run. The reports themselves stay private. Same prompts on both sides.

Code checks sit between the model and the screen: a mark must be named in the clerk's words; a line stands with no
model call when no earlier record names that kind of mark; a line whose earlier record is milder or counts fewer is
kept open, not struck; and a match in a different place goes to a person. With those checks, Gemini Nano on the
device finds about as many of the marks already on record as the cloud model does (7 of 8 against 6 of 8), with one
more wrong strike (1 of 6 against 0 of 6), and nothing leaves the computer. On 18
claims (2024 against 2023 and 2022), run on 25 Nov. That set shaped the checks, so the numbers flatter them:

| Same 18 claims, what the line shows | Nano, 17 Nov | Nano, today's code | Cloud, today's code |
|---|---|---|---|
| already recorded, found (struck, or kept open as smaller) | 4 of 8 | 7 of 8 | 6 of 8 |
| struck through, though no earlier record had it | 1 of 6 | 1 of 6 | 0 of 6 |
| struck through on a maybe | 2 of 4 | 0 of 4 | 0 of 4 |
| median time per claim | 4.3 s | 4.1 s | 1.1 s |

The one wrong strike on the device was "stitching loose" struck with an earlier "finger soiling": the code counted
soiling as wear. It now counts it as dirt, after that run. A fresh set frozen before any run, the 2023 check-out
against 2022, has only 4 claims: both marks already on record were found, the "no" stood, and the "maybe" was struck,
because the place check doesn't know "left hand side" from "low levels throughout".

Explaining a match is a job Nano does on the device. I asked for the one "same mark" sentence twice on each of 15
lines (the sample's 7 struck or kept-open lines and 8 real "already recorded" claims from my flat's reports), with
today's checks:

| "Why is this the same mark?", one sentence | Nano | Cloud |
|---|---|---|
| passed code's check within two tries | 23 of 30 | 26 of 30 |
| median time per try | 3.4 s | 1.1 s |

Four of Nano's seven misses were no answer within 30 seconds; the others, and all the cloud's, were quotes that weren't
word for word in either report ("base of the shower screen"). A line whose sentence fails just has no explanation,
and the quote stays the evidence. I read every sentence that passed: most explain the match well, and some are vague
("both refer to general areas"), which is why the sentence is highlighted as the model's and the party can edit it
before saving. I first had Nano write the whole statement. It kept the facts but often argued the wrong side, so now
code writes the statement and states the position, and Nano writes only this sentence.

On 26 Nov evening I changed the prompt to ask for the pairs of words outright ("Rub marks" is the "scuffing", and
"beside power point" is the "by socket"), required a quote from each report, and barred any size comparison. Same 15
lines, asked twice:

| "Why is this the same mark?", today's prompt | Nano | Cloud |
|---|---|---|
| passed code's check within two tries | 28 of 30 | 28 of 30 |
| median time per try | 2.1 s | 1.0 s |

A prompt that asked only for the words that differ read better when it passed, but passed less often (Nano 21, the
cloud 24, of 30), so it wasn't kept. Code checks the quotes and the form, not the reasoning: a passing sentence can
still be vague, which is why it is shown as the model's.

On 29 Nov, after reviewers pointed at a sentence that only said "crack" is the same as "crack", code stopped asking
for a sentence where the check-out's describing words all appear in the earlier record (the bedroom ceiling, the
grease, the limescale): there is nothing to explain, and the line says code saw the same words. A sentence that only
matches a word to itself is now refused. On the sample, Nano is asked on 4 lines instead of 7. The 30-ask tables above
were measured before this rule.

Later on 29 Nov reviewers found Nano's hall sentence still ended "'wall' is the same as 'wall'": one pair differed, so
it passed. Now a sentence that quotes the same words twice is refused (src/ai/case.ts, `pairProblems`; the iPhone has
the same check), and the prompt adds "Pair only words that differ: never say a word is the same as itself." Because
that changed the prompt, the sample's recorded runs were re-recorded for the sentence step only: every other answer is
the one Nano or the cloud gave on 26 Nov to the unchanged prompt, and the new prompts were asked live (Nano in Chrome
on my laptop; the cloud through the consented path on /measure). Sentences that passed code's check, sample, one run:

| "Why is this the same mark?", sample, 29 Nov rules | Gemini Nano | Cloud |
|---|---|---|
| lines asked | 4 | 6 |
| passed within two tries | 3 | 5 |

Nano's hall sentence now reads "'Rub marks' is the 'scuffing to wall', and 'beside power point' is the 'by socket'."
(its first try came back as broken JSON). Two refusals show the rule at work: Nano's first try on the bathroom
sealant ended "'bath' is along the 'bath'", and the cloud's grease sentence said "'inner door glass' is the 'inner door
glass'". Bedroom Two still gets no sentence from Nano. The cloud is asked on two lines Nano isn't (grease, limescale)
because its own reading of them differs: on limescale it quoted only "Limescale build-up to base", so the words no
longer all match.

## Apple's on-device model on a real iPhone

On 27 Nov the iPhone app (TestFlight) ran "Double-check all" on a copy of the sample, as the tenant, on an iPhone 17e
with Apple Intelligence on, through Firebase AI Logic's `.systemModel()`. One run, scored against the same public key:

| Sample, 13 marks, one run each | Apple's model (iPhone 17e) | Gemini Nano (laptop) | Gemini in the cloud |
|---|---|---|---|
| right | 11 of 13 | 12 of 13 | 11 to 13 (four runs) |
| wrong strikes | 0 | 0 | 0 |

Code settled 4 of the 13 before any model was asked (no earlier record uses a word for that kind of mark); Apple's
model answered the other 9 in 0.6 to 2.2 s each. It missed one mark already on record (Bedroom Two, "Rubbing to
paintwork above bed head") and called the "maybe" line not recorded, which leaves it charged for a person to raise.
The first run that day failed on 2 of 8 lines: Apple's guardrails refused clerk notes about a crack and dirt marks as
possibly unsafe, because the permissive setting covers plain-text answers only. The app now asks a refused line again
for plain text, still on the phone, and code checks the answer the same way; the next run answered all 9.

Before the code checks, on the first measurement, the cloud model read notes more accurately, which is why it's
offered, with consent, on the lines the device can't settle:

| Clerk text: 45 notes and 18 claims, model answers before code checks | On the device (Gemini Nano) | Cloud (gemini-3.5-flash-lite) |
|---|---|---|
| marks read from a note: precision / recall | 56% / 70% | 75% / 85% |
| "already recorded" claims found | 4 of 8 | 6 of 8 |
| right when it says "already recorded" | 4 of 7 | 6 of 6 |
| wrongly "already recorded" when it wasn't | 1 of 6 | 0 of 6 |
| median time per note / per claim | 2.0 s / 4.3 s | 1.2 s / 1.0 s |

## A larger synthetic key

The public sample has 13 marks. To check the core step on more cases, I wrote a second key of 95 made-up claim pairs
in UK clerk style (src/eval/pairs-v1.json, made by scripts/make-pairs.py), with an AI assistant's help, and committed
it before running any model on it (commit a147b67). Nothing in it comes from a real property. Each pair is one mark the
check-out calls new and the earlier records of that item, as the review would hold them:

| Pairs | n |
|---|---|
| On record, in different words ("rub marks beside power point" for "scuffing by socket") | 32 |
| On record, in clerk words outside code's word list ("abrasion", "nick", "black spotting", "scrape", "impact damage") | 5 |
| On record, in the same words | 13 |
| Recorded smaller (hairline, light, a smaller count): must stay open | 14 |
| Not on record, and no earlier word for that kind of mark: code settles it | 8 |
| Not on record, but the same kind of mark elsewhere (a trap) | 14 |
| Maybe: the earlier record is too vague to say ("various fixing holes to walls") | 9 |

Each pair goes through the review's own line check (code first, then the model, then code's checks on the answer) and
is scored with the same rules as /measure: right, safe (kept open or sent to a person), missed (a mark on record left
charged), wrong strike (a charge dropped that the record doesn't support). One run each (src/eval/pairs-results/):

| 95 pairs, one run each | Gemini Nano (laptop) | Gemini in the cloud | Cloud, before the vague-record rule |
|---|---|---|---|
| right | 74 | 81 | 79 |
| safe | 12 | 3 | 3 |
| missed | 5 | 10 | 8 |
| wrong strikes | 4 | 1 | 5 |
| on record, right (of 50) | 42 | 40 | 42 |
| recorded smaller, right (of 14) | 14 | 12 | 12 |
| not on record, right (of 22) | 10 | 22 | 22 |
| maybe, right (of 9) | 8 | 7 | 3 |
| median time per model answer | 1.7 s | 1.0 s | 1.0 s |

Code settled 13 pairs before any model was asked. The 5 marks recorded in words outside code's word list are missed by
every model, because code decides there is no earlier mention before asking: a real gap in the word list.

The first cloud run struck 5 "maybe" lines on vague records ("Usual scratches to cupboard fronts", "Edges chipped in
places"). After seeing that run I added a code rule that sends a line to a person when the quoted record is vague
("throughout", "in places", "various", "general", "usual" and a few more; src/ai/text.ts, `vagueRecord`). The rule was
written after seeing these 5 cases, so the after-numbers on this key flatter it. It does not catch "Grout dirty in
areas", which both models still struck.

Nano is better than the cloud on marks recorded smaller (14 of 14 against 12) and on vague records (8 of 9 against 7),
and misses fewer marks that are on record. It is worse on the traps: it struck 3 marks where an earlier record had the
same kind of mark somewhere else (a cracked wall tile above the bath for a crack to a floor tile by the basin; a chip to
the bath enamel for one to the bath panel; a ceiling crack by the window for one above the bed), which code's place check
doesn't know about. The cloud struck none. The cloud missed more marks that are on record (10 against 5, run to run it
varied between 8 and 10). If both must agree before a charge is struck, the same runs give 68 right, 21 sent to a
person, 5 missed and 1 wrong strike: Nano's three trap strikes go to a person, at the cost of more lines for one.

After these runs, and because of them, code learned the gaps this key showed: the clerk words abrasion, nick, black
spotting, scrape and impact damage; the places "by the basin", "above the bed" and the bath panel as a different place
from the bath enamel; and "in areas" as vague wording. On the answers the runs recorded, that sends Nano's three trap
strikes and both models' grout strike to a person, and the five marks code used to settle as new now go to a model.
The tables above are the runs before these fixes, and they stay the published numbers: a re-run on this key would
flatter the fixes, since they were made to fit it.

## Two models must agree

In a shared review each party's own device checks every line again: Gemini Nano in the landlord's Chrome, Apple's
model on the tenant's iPhone. Where the two checks differ, the line says so ("The two checks differ: worth talking
through"). Scored as a rule, a mark is struck only when both models say it is already recorded, and goes to a person
when they differ. One run of each model, recorded; the sample's key is mine, so these are checks, not benchmarks.

On the public sample (the runs on [/measure](https://gethandover.vercel.app/measure), 13 marks):

| Sample, one recorded run each | Nano | Cloud | Apple's model, iPhone 17e | Nano and the iPhone must agree | Nano and the cloud must agree |
|---|---|---|---|---|---|
| right | 12 | 13 | 11 | 11 | 12 |
| safe (kept open or to a person) | 1 | 0 | 1 | 2 | 1 |
| missed (on record, still charged) | 0 | 0 | 1 | 0 | 0 |
| wrong strikes | 0 | 0 | 0 | 0 | 0 |

No model struck anything wrongly on the sample, so agreement can't show its main benefit there. What it does show:
the iPhone's one miss (Bedroom Two, "Rubbing to paintwork above bed head") goes to a person instead of staying
charged, and the screw holes, which Nano sent to a person and the iPhone kept as charged, stay with a person.

On my real reports only Nano and the cloud have been run (25 Nov, 18 claims: 8 already on record, 6 not, 4 unclear):

| Real reports, 18 claims, one run each | Nano | Cloud | Both must agree |
|---|---|---|---|
| already on record, found (of 8) | 7 | 6 | 6 |
| already on record, sent to a person (of 8) | 0 | 0 | 1 |
| already on record, missed (of 8) | 1 | 2 | 1 |
| struck though no earlier record had it (of 6) | 1 | 0 | 0 |
| all lines sent to a person (of 18) | 8 | 1 | 10 |

Agreement keeps the cloud's zero wrong strikes and Nano's single miss, and the one mark Nano alone found goes to a
person rather than being lost. It costs reading: 10 of 18 lines go to a person, most of them lines Nano already called
unclear. It does not beat both models on every row. Code settled the remaining miss before any model was asked (no
earlier record uses a word for that kind of mark), so no model pair would catch it.

## Reading a photographed report

Older inventories are often paper, scans or phone photos of the pages, with no text for the importer to read. Gemini
Nano can read a page image on the device (`ONLY_ON_DEVICE`, image input). On 29 Nov I tested it in Chrome on my laptop,
first with no safeguards, on clean page images and on copies made to look like a phone photo (tilted 2 degrees,
blurred, lower contrast, JPEG quality 0.6):

| No safeguards, one read per page | Clean page | "Phone photo" |
|---|---|---|
| Sample reports, 4 typeset pages, 25 items: notes word for word | 50 of 50 | 48 of 50, one invented row |
| My real 2024 report, 3 inventory pages: notes word for word | 26 of 26 | 28 of 28 |
| My real 2024 report, 2 terms-and-conditions pages: entries invented | 44 and 23 | 32 and 6 |

Reading an inventory table is something Nano does well. The danger is the other pages: asked to read a page of terms
and conditions, it confidently produces rows like "Hallway / Mirror / small crack". So the reader has three
safeguards (src/import/photo-report.ts): a page check (one narrow question: is this an inventory table?), two
independent reads of each page that passes, keeping only lines both reads give word for word, and a person ticking
each line beside the page before it becomes the earlier record. The same real pages, with the safeguards:

| With the safeguards | Clean page | "Phone photo" |
|---|---|---|
| Real inventory pages 19, 35, 9: lines kept (notes word for word) | 11 (21 of 21) | 10 (17 of 17) |
| Real inventory pages: lines only one read gave, dropped | 6 | 8 |
| Real terms pages 39, 40: dropped by the page check | 0 of 2 | 1 of 2 |
| Real terms pages: invented lines left after the two reads | 0 (79 and 34 dropped) | 0 (67 dropped) |

The page check is weaker than I hoped: on my real report it called three of the four terms-page images an inventory
table. Reading twice is what stopped every invented line, because two reads of a page with no table don't invent the
same rows. The cost is coverage: lines only one read gives are left out (14 across the six inventory images),
and a page with a dense table can lose most of its lines (page 9 kept 1, with 4 left out).

The public sample (four page photos of the made-up 2024 report, one of them its terms page; the photo flow on the
start page) in two live runs: the page check dropped the terms page both times; all 12 lines were kept, 24 of 24
notes word for word, nothing invented. One read sometimes copied the room's reference number ("5 Kitchen"), so code
now drops a leading reference number from room and item names before comparing; before that, 8 of the 12 lines
failed the agreement check on those numbers alone. A page took 22 to 23 seconds (two reads and the check), the first
44 seconds while the model loaded, and the terms page 3 seconds.

Later on 29 Nov I printed the sample's 2024 report and photographed the four pages on an iPhone, in daylight on a
table, and those photos replaced the rendered pages on the start page (metadata removed). Nano's live run on them:
the page check dropped the terms page, both reads agreed on all 12 lines, every note word for word, nothing invented,
5 to 17 seconds per model call. That run is the one replayed for browsers without Nano.

Every strike that quotes a line read this way says so in its source ("read by Gemini Nano from a photo of page 3"),
on the review, the shared review and the evidence pack. These are one run per image on one laptop; the real pages
come from one report.

## Why the web app doesn't use PREFER_ON_DEVICE

The SDK can fall back to the cloud by itself when the device model isn't there. Here that would send a home's reports
to the cloud without anyone agreeing, so the web app pins each call: `ONLY_ON_DEVICE` for the first pass, and
`ONLY_IN_CLOUD` only behind a consent dialog that shows the exact words or photos. On the iPhone, the SDK's
`HybridModel` is built only inside the consented action, for the same reason.

## Nano screens, the cloud confirms

The same 77 photo questions, scored three ways from the runs above (no new run): Nano alone, the cloud alone, and the
cascade the app uses, where a photo goes to the cloud only if Nano says it shows the mark (a "no" or "unclear" from
Nano keeps it on the device; a Nano call that gives no answer still goes to the cloud):

| "Does this photo show X?" | Nano alone | Cloud alone | Nano first, cloud confirms |
|---|---|---|---|
| says yes when the mark is there | 44 of 45 | 25 of 45 | 24 of 45 |
| says yes when it isn't | 24 of 32 | 3 of 32 | 3 of 32 |
| photos sent to the cloud | 0 | 77 | 68 |

Of the 9 photos Nano kept on the device, 8 really didn't show the mark.

## The photo check runs in the cloud, by measurement

Each line with a check-out photo and an earlier photo of the same item has **Compare the photos**. The model is
asked one narrow question about each photo: does it show the mark the report describes, and how big? Code compares
the two answers, and the line gets a note ("the earlier photo shows it too", "no sign of it in the earlier photo,
worth a look", "both show it, and it looks bigger now"). The note never strikes a line or changes an amount.

I wanted this on the device, so I measured it first, on 40 of my own flat's clerk photos with a key written before
any run (that set was used once before, for reading photos without a question):

| "Does this photo show X?" | Nano, asked directly | Nano, describe first, code finds the words | Cloud, asked directly |
|---|---|---|---|
| says yes when the mark is there | 44 of 45 | 16 of 45 | 25 of 45 |
| says yes when it isn't | 24 of 32 | 9 of 32 | 3 of 32 |
| median time per photo | 1.8 s | 2.7 s | 1.3 s |

Nano said yes to most marks that weren't there, so its yes can't tell you anything here. In the cloud, a yes is right
about nine times in ten, but a no is weak: it
missed 20 of 45 marks that were there. So only a yes from both photos shows as "the earlier photo shows it too"; a no
only ever says the photo doesn't clearly show it. (77 questions: one per clearly visible mark the key records, 45,
and one per room-surface photo about a mark it doesn't, 32.) So text stays on
the device and the photo check goes to Gemini in the cloud, one line at a time, after the party sees the two photos
and the exact question ([src/ai/photo-check.ts](src/ai/photo-check.ts)). Earlier, asked to read damage from the same
photos with no question at all, Nano found the right kind of defect in 7 of 19 and gave 6 of 10 clean photos a false
mark, which is why the record itself always comes from the clerk's words.


