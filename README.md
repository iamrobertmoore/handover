# Handover

![The sample flat: a recorded Gemini Nano run at 4x speed puts a sticker on each of 13 marks the check-out calls new: green for the 5 found in an earlier report under different words, yellow for the 2 it called smaller and the 2 a person should look at, red for what is still charged; then, on the hall line, Nano's one sentence on why the two reports' words describe the same mark](docs/demo.gif)

**A check-out report says a mark is new. Handover finds it in an earlier report, on your own device, and both sides sign what's left with a key that never leaves their phone or computer.**

[Live app](https://gethandover.vercel.app) · [iPhone app](ios/) · [Changelog](CHANGELOG.md) · Apache 2.0

In England and Wales, when a tenancy ends, a clerk walks the flat and writes a check-out report (in US terms, the move-out inspection). Anything the
check-in didn't mention is written up as new, and new marks come out of the tenant's security deposit. But check-ins are often thin. The dent behind the bedroom
door may be written down, word for word, in a report from two tenancies ago. Finding it means opening years of PDFs
side by side and reading every room, with the same mark described in different words each time.

I built Handover after doing that by hand with my own flat's reports. You give it the check-out and any earlier
reports for the same home. Gemini Nano reads every clerk note in Chrome, on your computer, and looks for each mark the
check-out calls new in the earlier records of that room. A mark that was already there is struck through, with the
earlier words quoted and the earlier photo beside it, and its share of the proposed deduction falls away. Ask why,
and Nano says in one sentence which words in each report name the same mark and the same place. If the
earlier record called it hairline, light or slight, the line stays open, because it may have got worse. Then the
tenant and the landlord each agree or dispute every line that's left, on their own device, and sign, and the review
shows the deduction they agreed. On a disputed line, **Write my case** gives each party a short statement for the
deposit scheme: code writes the facts and the party's position, Nano writes the sentence that explains the match, and
the statement is signed with that party's view. Each signature covers the exact lines, amounts and views, so anyone with the code can
check later that nothing changed, and what's still disputed goes to the deposit scheme as a printable evidence pack.

Deposit disputes are common: 46,950 went to adjudication in England and Wales in the year to March 2025, and damage
was at issue in 49% of the disputes handled by TDS Insured
([TDS Statistical Briefing 2024/25](https://www.tdsgroup.uk/statistical-briefing), tables 8 and 9).

## Try it

Any browser works. In desktop Chrome on a computer that can run Chrome's built-in Gemini Nano
([requirements](https://developer.chrome.com/docs/ai/get-started)), the sample runs on the device; the first run may
download the model. In any other browser, the start page offers the sample on **Gemini in the cloud**, after one
consent that shows the report text, or a **recorded run**: Gemini Nano's own answers on the sample, recorded in
Chrome, played through the same checks, with "Play 4x faster" and "Skip to the result".

| Try this | Watch what happens |
|---|---|
| Open [gethandover.vercel.app](https://gethandover.vercel.app) and click **Try a sample flat** | About two minutes on the device (the first time, Chrome also downloads the model). Marks the earlier tenancy's report already had, in different words, are struck through with those words quoted and the earlier photo next to the new one. Marks it called hairline or light stay open. The header shows how much of the proposed deduction is for marks already recorded, and the ledger shows 0 characters left the device. |
| On the first struck line in the hall, click **Why is this the same mark?** | Gemini Nano, on the device, says in one sentence why "scuffing to wall by socket" and "Rub marks to paintwork beside power point" are one mark. Code checks the sentence before it's shown: its quotes must be in the reports, it must use words from both, and it can't take a side or mention money. The sentence is highlighted as the model's. |
| On any line marked **Needs a person to look**, click **Ask Gemini in the cloud** | The device couldn't settle it. In the sample: the brown stains, which the earlier report only covers with "some marking throughout", and the screw holes above the skirting, which Nano matched to plug holes at high level until code saw the places differ. Before anything is sent you see the exact prompt and its length. Send it, and the ledger records one cloud call, who agreed, and how many characters went. |
| Click **Share with the other party**, then open the link as the other party (switch Tenant/Landlord at the top) | Again you see exactly what will be stored first. Each party takes a view on every line and signs. Once both have signed, the review is closed and can't be changed. The code also opens it in the [iPhone app](ios/). |
| As the party who disputes a line, click **Write my case** | A statement for the deposit scheme: the clerk's words, the earlier record, the explanation of the match, and your position and amount. Code writes all of it except the highlighted sentence. Save it and it becomes part of what you sign; the evidence pack shows both parties' cases side by side. |
| Open [a signed review of the sample flat](https://gethandover.vercel.app/verify/hn5jpyv4mq65) | "Both signatures check out": the tenant signed in the iPhone app, the landlord in a browser. It is made from the recorded run of the sample, and says so. Your browser rebuilds what each party signed and checks it. **Check it without this site** gives you the three files and the `openssl` command. The [evidence pack](https://gethandover.vercel.app/pack/hn5jpyv4mq65) is the same review laid out for a deposit scheme. |

The sample flat is made up, but the photos are real wear in a lived-in home, cropped and with all metadata removed.
To use your own reports, drop the PDFs on the start page. They're opened in the browser and never uploaded.

## How it works

```
check-out PDF + earlier PDFs ──► read in the browser (pdf.js), never uploaded
                                     │
        every clerk note ──► Gemini Nano on the device: which marks does this note call new?
                                     │      code: keep a mark only if the clerk's words name that kind of defect
                                     ▼
        each new mark ──► code: does any earlier record of this room use a word for that kind of defect?
                                     │ no ─► stands as new, no model asked
                                     │ yes
                                     ▼
                         Gemini Nano on the device: is it already recorded? quote it.
                                     │      code: the quote must really be in that record, name the defect, and be in the same place
                                     ▼
              struck through with the quote │ stands │ needs a person ─► Gemini in the cloud, only after consent
                                     │
        share (consent, text only) ──► Firestore ──► the other party in Chrome or on the iPhone ──► both sign
```

The model reads the text and finds candidates; code decides what each line shows. A line is only struck through with
a quote that code has found word for word in an earlier record, naming the same kind of mark and, where both say,
the same place. That stops most wrong strikes, not all of them (see the measurements below).

## Firebase AI Logic in this app

| # | What | Why it matters | Where |
|---|---|---|---|
| 1 | Gemini Nano, `InferenceMode.ONLY_ON_DEVICE` | Every note, every check and every explanation runs on the device, so a home's reports never leave it by default | [src/ai/firebase.ts](src/ai/firebase.ts), [src/core/review.ts](src/core/review.ts) |
| 2 | Structured output with a JSON schema | Answers come back as marks from a closed list, so code can compare reports | [src/ai/text.ts](src/ai/text.ts), [src/core/vocabulary.ts](src/core/vocabulary.ts) |
| 3 | Gemini in the cloud, `InferenceMode.ONLY_IN_CLOUD`, on one line at a time, through the Agent Platform (Vertex AI) backend at `global` | Only for a line the device couldn't settle, after the party sees the exact prompt | [src/app/Review.tsx](src/app/Review.tsx), [src/ai/firebase.ts](src/ai/firebase.ts) |
| 4 | App Check: reCAPTCHA Enterprise on the web; on the iPhone, the debug provider in development builds (App Attest is wired in code but needs a paid Apple developer team, which this build doesn't have) | Cloud calls are refused without it | [src/ai/appcheck.ts](src/ai/appcheck.ts), [ios/Handover/AppCheckSetup.swift](ios/Handover/AppCheckSetup.swift) |
| 5 | Firebase AI Logic for iOS (SDK 12.19.3): `.systemModel()`, Apple's on-device model with a typed answer, and `HybridModel(primary: systemModel, secondary: gemini-3.5-flash-lite)` built only after consent | The other party gets a second reading of each shared line on their own iPhone, put through the same quote check, and Apple's model writes the one sentence of their case, put through the same sentence check. On an iPhone without Apple Intelligence, a line can go to Gemini in the cloud once the party has seen the exact words; the ledger records where each answer came from | [ios/Handover/AI/OnDeviceModel.swift](ios/Handover/AI/OnDeviceModel.swift), [ios/Handover/Core/EarlierCheck.swift](ios/Handover/Core/EarlierCheck.swift), [ios/Handover/Core/CaseWriter.swift](ios/Handover/Core/CaseWriter.swift) |
| 6 | Image input, `ONLY_IN_CLOUD`, one photo per prompt with a JSON schema | The photo check, routed to the cloud because the cloud model answers a photo question far more reliably (table below); the party sees the photos first | [src/ai/photo-check.ts](src/ai/photo-check.ts), [src/app/Review.tsx](src/app/Review.tsx) |
| 7 | Firestore with rules | Lines are fixed once shared; a signature must carry its key and can never be changed; a party's case freezes when they sign; a review both parties signed is closed | [firestore.rules](firestore.rules), [src/core/shared.ts](src/core/shared.ts) |
| 8 | Gemini Nano writing one plain sentence, `ONLY_ON_DEVICE`, with a JSON schema | Explains why two clerks' different words are the same mark, on the review and in each party's case. Code writes everything around it and checks the sentence first | [src/ai/case.ts](src/ai/case.ts), [src/app/CaseBox.tsx](src/app/CaseBox.tsx) |

## Measured accuracy

I measured each model step on clerk reports from my own flat before building on it, with the answer key written
before any run. The reports themselves stay private. Same prompts on both sides.

Code checks sit between the model and the screen: a mark must be named in the clerk's words; a line stands with no
model call when no earlier record names that kind of mark; a line whose earlier record is milder or counts fewer is
kept open, not struck; and a match in a different place goes to a person. With those checks, Gemini Nano on the
device finds more of the marks already on record than the cloud model does, and nothing leaves the computer. On 18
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

Before the code checks, on the first measurement, the cloud model read notes more accurately, which is why it's
offered, with consent, on the lines the device can't settle:

| Clerk text: 45 notes and 18 claims, model answers before code checks | On the device (Gemini Nano) | Cloud (gemini-3.5-flash-lite) |
|---|---|---|
| marks read from a note: precision / recall | 56% / 70% | 75% / 85% |
| "already recorded" claims found | 4 of 8 | 6 of 8 |
| right when it says "already recorded" | 4 of 7 | 6 of 6 |
| wrongly "already recorded" when it wasn't | 1 of 6 | 0 of 6 |
| median time per note / per claim | 2.0 s / 4.3 s | 1.2 s / 1.0 s |

### Why the web app doesn't use PREFER_ON_DEVICE

The SDK can fall back to the cloud by itself when the device model isn't there. Here that would send a home's reports
to the cloud without anyone agreeing, so the web app pins each call: `ONLY_ON_DEVICE` for the first pass, and
`ONLY_IN_CLOUD` only behind a consent dialog that shows the exact words or photos. On the iPhone, the SDK's
`HybridModel` is built only inside the consented action, for the same reason.

### The photo check runs in the cloud, by measurement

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

## Signatures anyone can check

Signing writes a statement: the review code, the party, the time, and one row per line with the check-out's words,
the verdict, the earlier quote, the proposed amount and that party's agree or dispute. The party's device signs it
with ECDSA P-256: a non-extractable Web Crypto key kept in that browser, or on the iPhone a Secure Enclave key where the phone has one, otherwise a Keychain key that can't leave that phone
([src/core/statement.ts](src/core/statement.ts), [ios/Handover/Core/Statement.swift](ios/Handover/Core/Statement.swift)).
`/verify/{code}` rebuilds both statements from the review as it stands and checks them in the browser; change one
word, amount or view and the check fails. Both apps build the statement byte for byte the same way: a shared test
file ([fixtures/statement-vectors.json](fixtures/statement-vectors.json)) has signatures made by each side, and each
side's tests verify the other's. There are no accounts, so a key proves a signature hasn't changed, not who holds
the key: each party can read out their key's fingerprint to the other when they sign.

## What leaves the device

| When | What | Who decides |
|---|---|---|
| Reading and checking | Nothing | |
| **Ask Gemini in the cloud** on one line | The clerk's words for that line and the earlier records of the same room, shown in full first | The party who clicks, recorded in the ledger |
| **Why is this the same mark?** or **Write my case** | Nothing: Nano writes on the device. In a browser without Nano, the one prompt goes to the cloud only after it's shown in full | The party who clicks |
| **Share with the other party** | Each line, the earlier records it was checked against and what was found. No photos, PDF, names or address | The party who shares, recorded with the character count |
| **Sign** | That party's views, the signature and the public key. The private key stays on the device | The party who signs |

## Run it yourself

```bash
npm ci
cp .env.example .env.local   # your Firebase web config, reCAPTCHA Enterprise site key, App Check debug token
npm run dev
npm test
```

The iPhone app has its own [README](ios/README.md). It opens a shared review by code or link, shows each line with
Chrome's answer, adds the iPhone's own on-device reading (iPhone 15 Pro or later with Apple Intelligence on), and
lets that party agree, dispute and sign. Its prompt and checks are ports of the web code, and a parity test compares
them with answers produced by the web code itself.

## Limits

- Gemini Nano answers differ a little from run to run. The quote check means a wrong answer leaves a line standing
  rather than striking it, but which earlier report a match is quoted from can change.
- Report import knows three clerk formats item by item or room by room. Anything else keeps every photo but may need
  more reading.
- A review is opened by its 12-character link; there are no accounts, so each party signs under the role they choose.
  A signature shows the review hasn't changed since it was signed; comparing key fingerprints is how the parties
  know whose key it is.
- The place check knows a short list of places (socket, switch, skirting, high or low level, window, door, radiator,
  bed head, bath). Two marks in places it doesn't know, or described without a place, aren't told apart.
- The severity check reads the clerk's words (hairline, light, slight, minor, small, a count like 2x). A clerk who
  writes "crack" both times for a crack that grew is not caught.

Built for #BuildHybridAI 2026. Licensed under [Apache 2.0](LICENSE).
