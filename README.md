# Handover

![The sample flat checked by Gemini Nano: a sticker on each mark the check-out calls new, then Nano's sentence on why the hall scuff is the same mark as the earlier rub marks](docs/demo.gif)

**A move-out report says a mark is new. Handover checks it against the earlier reports with Gemini Nano on the landlord's computer, and when the tenant has an iPhone, Apple's own model checks again on it every line that needs a model. A charge is struck only with the earlier words quoted, and both sides sign what's left with a key that never leaves their device.**

[Demo video (3 min)](https://www.youtube.com/watch?v=CYghtmSkg6o) · [Live app](https://gethandover.vercel.app) · [iPhone app on TestFlight](https://testflight.apple.com/join/RB77R1tm) · [Changelog](CHANGELOG.md) · Apache 2.0

When a tenancy ends in England and Wales, a clerk walks the flat and writes a check-out report (in US terms, the
move-out walkthrough report). Anything the check-in didn't mention is written up as new, and new marks come out of the
tenant's security deposit. But check-ins are often thin. The dent behind the bedroom door may already be written down
in a report from two tenancies ago, in different words. Finding it means opening years of PDFs side by side.

I'm a landlord, and I built Handover after doing that by hand with my own flat's check-out reports from four
tenancies. Of the 18 marks one of those check-outs called new, 8 were already written down in an earlier record of the
same flat, and 4 more might have been. A charge for a mark that's already on record is hard to defend at the deposit
scheme, so I'd rather find it before the claim goes in. Gemini Nano reads every clerk note in Chrome, on
your computer, and looks for each "new" mark in the earlier records of that room. A mark that was already there is
struck through with the earlier words quoted, Nano says in one sentence why it's the same mark, and its share of the
deduction falls away. If the earlier record called it hairline or light, the line stays open, because it may have got
worse. Then tenant and landlord each agree or dispute every line on their own device, write their case for the
deposit scheme on a disputed line, and sign.

Deposit disputes are common: 46,950 went to adjudication in England and Wales in the year to March 2025, and damage
was at issue in 49% of the disputes handled by TDS Insured
([TDS Statistical Briefing 2024/25](https://www.tdsgroup.uk/statistical-briefing), tables 8 and 9).

## Try it

| Try this | Watch what happens |
|---|---|
| Open [gethandover.vercel.app](https://gethandover.vercel.app) and click **Try a sample flat** | Gemini Nano reads every clerk note on your computer and finds the marks an earlier report already has. Each match is struck through with the earlier words quoted and Nano's one-sentence reason, and its money comes off. The ledger shows 0 characters sent. |
| On the start page, click **Try it with the earlier report as photos** | The sample's 2024 report as four page photos. Gemini Nano drops the terms-and-conditions page, reads the other three twice, and you tick what it read beside each page; then the review runs on your ticks. Without Nano, its recorded reading plays. |
| Open [/measure](https://gethandover.vercel.app/measure) | The sample's answer key is public. Run Nano or the cloud on it and see each of the 13 marks scored: right, safe, missed or wrong strike. |
| **Share with the other party**, then open the code as the tenant | Each party agrees or disputes every line and signs. On a disputed line, **Write my case** drafts a statement for the deposit scheme. |
| On an iPhone, install the [iPhone app from TestFlight](https://testflight.apple.com/join/RB77R1tm) and tap **No code? Try the sample flat** | Your own copy of the sample, as the tenant. Apple's on-device model double-checks each line through Firebase AI Logic; without Apple Intelligence, a line can go to Gemini in the cloud after you see the exact words. |
| Open [a signed review](https://gethandover.vercel.app/verify/hn5jpyv4mq65) | Your browser rebuilds what each party signed and checks both signatures. The [evidence pack](https://gethandover.vercel.app/pack/hn5jpyv4mq65) is the same review for a deposit scheme. |

Nano needs desktop Chrome on a supported computer ([requirements](https://developer.chrome.com/docs/ai/get-started));
the first run may download the model. In any other browser the sample runs on Gemini in the cloud after one consent
that shows the text, or as a recorded run of Nano's own answers. The sample flat is made up; its photos are real wear
in a lived-in home, with metadata removed. Your own PDFs can be dropped on the start page; they're never uploaded.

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

The model reads and finds candidates; code decides what each line shows. A line is struck only with a quote that
code has found word for word (ignoring case and punctuation) in an earlier record, naming the same kind of mark and,
where both say, the same place.

**Why on the device:** the person who runs this is usually a letting agent with hundreds of flats and years of reports
for each. On the device every check costs nothing, and reports that carry tenants' names are never uploaded. The cloud
is a choice per line, so the web app pins each call with `ONLY_ON_DEVICE` or `ONLY_IN_CLOUD` rather than letting the
SDK fall back on its own, and refuses any answer that Firebase AI Logic reports came from the other route.

## Firebase AI Logic in this app

| # | What | Why it matters | Where |
|---|---|---|---|
| 1 | Gemini Nano, `InferenceMode.ONLY_ON_DEVICE`, with a JSON schema | Every note, check and explanation runs on the device, as marks from a closed list that code can compare | [src/ai/firebase.ts](src/ai/firebase.ts), [src/ai/text.ts](src/ai/text.ts) |
| 2 | Gemini in the cloud, `ONLY_IN_CLOUD`, one line at a time (Vertex AI backend) | Only for a line the device couldn't settle, after the party sees the exact prompt | [src/app/Review.tsx](src/app/Review.tsx) |
| 3 | Image input: Nano screens each photo on the device, and only a photo Nano sees the mark in goes to the cloud to confirm | As accurate as the cloud alone, with fewer photos sent ([measured](docs/MEASUREMENTS.md)) | [src/ai/photo-check.ts](src/ai/photo-check.ts) |
| 4 | Image input: Gemini Nano reads a photographed or scanned earlier report, page by page. It first checks the page is an inventory table, reads it twice and keeps only lines both reads agree on; a person ticks each line beside the page | Old inventories are often paper or scans. The pages never leave the device, and a strike that quotes a line says it was read from a photo of the page ([measured](docs/MEASUREMENTS.md#reading-a-photographed-report)) | [src/import/photo-report.ts](src/import/photo-report.ts), [src/app/PhotoRead.tsx](src/app/PhotoRead.tsx) |
| 5 | Gemini Nano writing one sentence, checked by code first | Says why two clerks' different words are the same mark, on the review and in each party's case | [src/ai/case.ts](src/ai/case.ts) |
| 6 | Firebase AI Logic for iOS: `.systemModel()` (Apple's on-device model, typed answers) and `HybridModel(primary: systemModel, secondary: gemini-3.5-flash-lite)` built only after consent | The other party's own second reading of each line, and the sentence of their case, on their iPhone through the same checks | [ios/Handover/AI/OnDeviceModel.swift](ios/Handover/AI/OnDeviceModel.swift), [ios/Handover/Core/CaseWriter.swift](ios/Handover/Core/CaseWriter.swift) |
| 7 | App Check: reCAPTCHA Enterprise on the web, App Attest in the iPhone's TestFlight build | Cloud calls are refused without it | [src/ai/appcheck.ts](src/ai/appcheck.ts), [ios/Handover/AppCheckSetup.swift](ios/Handover/AppCheckSetup.swift) |
| 8 | Firestore with rules | Lines are fixed once shared; a signature can never change; a party's case freezes when they sign | [firestore.rules](firestore.rules) |

## Measured accuracy

I measured every model step on clerk reports from my own flat before building on it, with the answer key written
before any run (the reports stay private):

| | Gemini Nano, on the device | Gemini in the cloud |
|---|---|---|
| Marks already on record, found (8 claims) | 7 of 8 | 6 of 8 |
| Struck though no earlier record had it (6 claims) | 1 of 6 | 0 of 6 |
| "Why is this the same mark?" sentence passing code's check (30 asks, 26 Nov prompt, before the same-words rule) | 28 of 30 | 28 of 30 |
| Median time per claim | 4.1 s | 1.1 s |

On the public sample at [/measure](https://gethandover.vercel.app/measure), one Nano run on my laptop got 12 of 13 right
and sent the 13th to a person; four cloud runs got 11, 13, 13 and 11; and Apple's on-device model, run through the
iPhone app on a real iPhone 17e, got 11 of 13. No run struck anything it shouldn't. The "same mark" sentence there is
re-recorded under today's rules (29 Nov: no sentence where both reports use the same words, and none that sets a word
against itself): Nano 3 of 4 passed, the cloud 5 of 6; the 28 of 30 above was asked before those rules. I wrote that
sample and its key, so it's a check anyone can rerun, not a benchmark. On a larger key of 95 made-up claim pairs, also
written before any run, one run each: Nano 74 right with 4 wrong strikes, the cloud 81 right with 1 (Nano struck three
marks that were recorded elsewhere on the same item). Photos, timings and every set:
[docs/MEASUREMENTS.md](docs/MEASUREMENTS.md).

## Signatures and what leaves the device

Signing writes a statement with one row per line (the check-out's words, the verdict, the earlier quote, the amount
and that party's view) and signs it with ECDSA P-256: a non-extractable key in the browser, or a Secure Enclave or
Keychain key on the iPhone ([src/core/statement.ts](src/core/statement.ts)). `/verify/{code}` rebuilds both statements
and checks them; change one word and the check fails. Both apps build the statement byte for byte alike, and each
side's tests verify the other's signatures. There are no accounts, so a key proves a signature hasn't changed, not who
holds it; parties can read out their key's fingerprint when they sign.

| When | What leaves the device | Who decides |
|---|---|---|
| Reading, checking, explaining | Nothing | |
| **Ask Gemini in the cloud** on one line | That line's words and the earlier records of the room, shown in full first | The party who clicks, recorded in the ledger |
| **Share with the other party** | Each line and what was found. No photos, PDF, names or address | The party who shares, with the character count |
| **Sign** | That party's views, the signature and the public key | The party who signs |

## Run it yourself

```bash
npm ci
cp .env.example .env.local   # your Firebase web config, reCAPTCHA Enterprise site key, App Check debug token
npm run dev
npm test
```

The iPhone app has its own [README](ios/README.md), with steps to install it on your own iPhone with a free Apple account.

## Limits

- Nano's answers vary a little from run to run. A wrong answer leaves a line standing rather than striking it, but
  which earlier report a match is quoted from can change.
- Import knows three clerk formats item by item; others keep every photo but may need more reading.
- The place check knows a short list of places (socket, switch, skirting, window, door, bed head and a few more), and
  the severity check reads the clerk's words (hairline, light, slight, a count). A crack written as "crack" both times
  isn't caught growing.

Built for #BuildHybridAI 2026. Licensed under [Apache 2.0](LICENSE).
