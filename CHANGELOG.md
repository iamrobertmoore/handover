# Changelog

## Unreleased

Nothing yet.

## v0.1.0 (30 Nov 2026): the #BuildHybridAI submission

- **README:** the lead says Apple's double-check runs when the tenant has an iPhone; the 30-ask sentence run is labelled
  with its prompt date.
- **The sample runs offline once the start page has loaded:** the start page fetches the sample's report photos and
  clerk photos up front, so a Gemini Nano run with the network off still has them (src/app/warm.ts).
- **Gaps the 95-pair key showed, closed in code, web and iPhone:** clerk words code didn't know (abrasion, nick, black
  spotting, scrape, impact damage), places it didn't know (by the basin, above the bed, the bath panel apart from the
  bath enamel), and "in areas" as vague wording. Made after seeing that key's results, so its published numbers are
  the runs before these fixes (src/ai/text.ts, ios/Handover/Core/EarlierCheck.swift, MarkWords.swift).
- **Photograph the old report.** An earlier report that is paper, a scan or phone photos of its pages is read by Gemini
  Nano on the device, page by page, with three safeguards: a page check drops pages that aren't an inventory table,
  each kept page is read twice and only lines both reads agree on are kept, and a person ticks each line beside the
  page before it counts. A strike that quotes one says "read by Gemini Nano from a photo of page N", on the review,
  the shared review and the evidence pack. The sample's 2024 report is on the start page as page photos, with Nano's
  recorded reading for browsers without Nano (src/import/photo-report.ts, src/app/PhotoRead.tsx,
  docs/MEASUREMENTS.md "Reading a photographed report").

- **iPhone app on TestFlight.** Release builds prove themselves to Firebase App Check with App Attest (DeviceCheck
  where App Attest isn't supported); the entitlement is Release only, so the free-account install steps in ios/README.md
  still work. Checked on an iPhone 12 Pro from TestFlight: a cloud double-check came back through App Attest.
- **No code? Try the sample flat** on the iPhone's first screen: it copies the made-up sample's shared review to a new
  code for that person and opens it as the tenant. Only what the landlord shared is copied (the lines, their stances,
  the first check's ledger), never anyone else's stances, double-checks, cases or signatures (ios/Handover/Core/SampleCopy.swift).
- **A refused double-check is asked again as plain text.** On an iPhone 17e, Apple's model answered 6 of the 8 lines it
  was asked and refused 2 as possibly unsafe, the bedroom ceiling crack among them. Its permissive guardrails cover text
  answers only, so after a refusal the iPhone asks the same question for plain text, still on the device, and code reads
  the JSON out of it and checks it as before (ios/Handover/AI/OnDeviceModel.swift).
- **Without Gemini Nano, the sample plays Nano's recorded run in about 10 seconds** under one banner that says so, with
  a live cloud run one consent away (the consent still shows the exact text and its length) and, where Chrome can run
  Nano but hasn't downloaded it, the download starting in the background (src/app/Review.tsx, src/app/App.tsx).
- **Every answer must come from the route its call allowed.** The web refuses an answer whose `inferenceSource` isn't
  the pinned mode (src/ai/route.ts); the iPhone refuses an on-device answer not reported as Apple's model.
- **/measure compares three models on one key:** Nano, the cloud and Apple's model on a real iPhone 17e (recorded
  runs), plus a column where two models must agree before a charge is struck (docs/MEASUREMENTS.md, "Two models must
  agree").
- **Accessibility:** an axe WCAG 2.1 AA scan of the landing page, /measure, a shared review, /verify and the evidence
  pack, at 1280 and 375 px wide, found no violations (automated checks only).
- **No "same mark" sentence where there is nothing to explain.** When the check-out's describing words all appear in
  the earlier record, code asks no model and says so; a sentence that only matches a word to itself is refused, on
  the web and the iPhone, including in a party's case (src/ai/case.ts, ios/Handover/Core/CaseWriter.swift).
- **Apple's on-device model measured on a real iPhone 17e:** 11 of 13 on the public sample's key, no wrong strikes,
  one run (docs/MEASUREMENTS.md).
- **Sign from the bottom of the list.** After the last line, web and iPhone say how many lines still need your view
  and go to the first one, or, once every line has one, sign right there instead of scrolling back to the top.

- The "same mark" sentence names the pairs of words outright and must quote both reports: Nano and the cloud each
  passed code's check 28 times in 30 (from 23 and 26). /measure compares Nano's recorded run with a recorded cloud run,
  and says which runs were timed; the README gives the cloud's spread over four runs (11 to 13 of 13).
- **/measure: Measure it yourself.** The sample flat's answer key is public (src/app/sample-key.ts). The page runs the
  review's own steps on Gemini Nano in the browser, on Gemini in the cloud after consent, or on Nano's recorded run,
  scores each against the key line by line (right, safe, missed, wrong strike) with every "same mark" sentence, and
  downloads any run as JSON. First live runs: Nano 12 of 13 right, the cloud 11.
- Photo check: Gemini Nano looks at each photo on the device first; a photo goes to the cloud only when Nano sees the
  mark, for the cloud to confirm. On the 77 test questions: 24 of 45 found against the cloud's 25, the same 3 false yeses, 9 photos kept on the device.
- Every match gets Nano's "why it's the same mark" sentence during the run. A "same mark" sentence can no longer compare
  how big or bad the mark is (it could concede a party's point). Quotes count ignoring "a", "an", "the" and punctuation.
- On a struck line the tenant can only agree the charge is dropped. Before both sign, undecided money reads "not yet
  agreed", not "held". Measurements moved to docs/MEASUREMENTS.md; README says why the checks run on the device.
- **Why is this the same mark?** On a struck or kept-open line, Gemini Nano writes one sentence on the device saying
  which words in each report name the same mark and the same place. Code checks it first (its quotes are in the
  reports, it uses words from both, no numbers, money or side) and it is shown highlighted as the model's. The
  recorded run of the sample includes Nano's answers.
- **Write my case.** On a disputed line, each party gets a short statement for the deposit scheme: code writes the
  clerk's words, the earlier record and the party's position and amount; Nano adds the explanation of the match, or the
  party's own reason in one sentence. Saved, it is signed as a `case` row in that party's statement; Firestore freezes
  it once they sign; the evidence pack shows both parties' cases. Measured on 15 lines: Nano's sentence passed code's check
  23 times in 30, the cloud's 26. A shared fixture (fixtures/case-checks.json) holds the checks and statements.

- Photo check: on a line with a check-out photo and an earlier photo of the item, Gemini in the cloud is asked whether
  each photo shows the described mark, after the party sees both photos and the question; code compares the answers
  and adds a note, never a verdict. Measured first: Nano said yes to 24 of 32 marks that weren't there, the cloud 3 of 32.
- Every answer shows where Firebase AI Logic says it ran (inferenceSource on the web, the model version on the
  iPhone), and the ledger follows it. Cloud calls go through Vertex AI at the global location.
- The iPhone's double-check is hybrid: Apple's model first; Gemini in the cloud only after consent to the exact words.
- Struck lines read "Agree: drop" and "Dispute: charge". The iPhone's signing key is device-only and never syncs.

- A place check in code: when the check-out and the earlier record both say where a mark is and the places differ
  ("screw holes above skirting" against "plug holes at high level"), the line goes to a person instead of counting
  as a match.
- A shared review keeps how its first check ran (live on the device, the recorded run of the sample, or the cloud),
  and the review, the pack and the iPhone say so.
- The deposit held can be given; once both sign, the review shows what goes back to the tenant, what goes to the
  landlord and what the scheme holds, and the deposit is part of what each party signs. Landlord is the default role.

- Signed reviews anyone can check. Each party signs a statement of the lines, the proposed amounts and their own view
  of each line with an ECDSA P-256 key held on their device (a non-extractable Web Crypto key in the browser, the
  Secure Enclave on an iPhone). `/verify/{code}` checks both signatures in the browser and offers the files and the
  openssl command to check them without the site. `/pack/{code}` is a printable evidence pack for the deposit scheme.
  A shared test vector holds signatures made by the web and by the iPhone, and each verifies the other's. Firestore
  rules refuse a signature without a key and any change to one once given.
- The start page says who runs the check (whoever holds the reports, usually the landlord or agent) and labels the
  demo as the sample flat. Recorded-smaller and to-look-at lines are counted separately.

- Closed vocabulary for rooms, items and marks, and the JSON schema the model must answer in.
- Escalation rules: schema failure or timeout, two on-device reads disagreeing on a firm mark, and a flagged item
  with no marks. Each rule has a plain-words explanation for the ledger.
- Check-out diff by room and item, with photo evidence for every new mark.
- Per-room ledger of what stayed on the device and what was sent with consent.
- Tests and CI.
- On-device reader: two timed passes through Firebase AI Logic, runaway answers aborted.
- Clerk report import in the browser (pdf.js): InventoryBase reports item by item with photo captions and gallery
  links to full-size originals; iSurvey and Word exports by room. Unrecognised files keep every photo.
- Cloud calls go through App Check (reCAPTCHA Enterprise; a debug token in local development) and can be cancelled.
- Review screen: drop the check-out PDF and any earlier reports, or try a sample flat. Every clerk note the
  check-out calls new is read on the device into a line; each line is checked against the earlier records of the
  same room, and a line found earlier is struck through with the earlier words quoted. Lines the device cannot
  settle can be sent to Gemini in the cloud, after the party sees the exact prompt. Tenant and landlord each agree
  or dispute every line. A ledger lists every model call, where it ran and how many characters left the device.
- Sections that hold readings, keys, alarm tests or summaries are skipped, and a mark stands only if the clerk's
  words name that kind of defect.
- The sample flat has photos of real wear in a lived-in home, cropped and stripped of all metadata. Where the
  earlier report recorded a mark, both reports carry a photo of it.
- A line stands, without asking any model, when no earlier record for the room uses a word for that kind of defect.
  A line is struck only with a quote, so this cannot strike anything.
- A note the device cannot read is tried twice, then kept as a line for a person; it never disappears.
- The check-in column is labelled with the year the tenancy began.
- Live at https://gethandover.vercel.app (Vercel), with App Check on cloud calls through reCAPTCHA Enterprise.
- Sharing and signing: once every line is settled, a party can share the review. A consent dialog shows exactly the
  text that will be stored (each line, the earlier records it was checked against, what was found; no photos, no PDF)
  and its length. The other party opens it by link, or by code in the iPhone app, takes a view on every line and signs.
  Firestore rules keep the lines fixed after sharing, let signatures only be added, close the review once both have
  signed, and refuse listing.
- A recorded run of the sample for browsers that cannot run Gemini Nano: the model's real answers, matched to their
  exact prompts, replayed at their real timings through the same checks, and labelled as a replay throughout.
- iPhone app (SwiftUI, Firebase AI Logic for iOS): opens a shared review by code or handover:// link, shows Chrome's
  answer for each line, adds a second reading from the iPhone's own on-device model through the same quote check,
  and lets that party agree, dispute and sign. Parity tests compare its prompt and checks with the web code's output.

- Review round 2 fixes:
  - A mark an earlier record calls hairline, light, slight, minor or small, or counts fewer of, is never struck:
    code keeps the line open as "recorded before, but smaller", since it may have got worse.
  - Proposed deductions on each line (the sample has a made-up schedule). The review shows how much of the total is
    for marks already recorded; once both parties sign, the shared review shows the agreed deduction, what was
    dropped and what is still disputed.
  - In a browser without Gemini Nano, the sample can run on Gemini in the cloud after one consent, with calls spaced
    to stay inside the free tier. The recorded run gains "Play 4x faster" and "Skip to the result".
  - Earlier records are labelled by tenancy ("this tenancy's check-in", "earlier tenancy (2022 to 2024)").
  - A line the device called "not recorded" can be checked again in the cloud, with consent.
  - The sample's earlier report words its marks differently from the check-out, so finding them needs the model.
- Design pass on every web and iPhone screen, visual and layout only: labels and room names in the body face and
  sentence case, no tracked capitals or middle-dot strings, progress lines instead of pulsing dots, one evidence
  column per line with larger photos, money facts on their own rows, focus, active and disabled states, a
  reduced-motion fallback, and on the iPhone no card inside a card and 44-point targets. README GIF remade.
- Redesign, web and iPhone, visual and layout only: every mark gets a dot sticker whose colour is the verdict (red
  still charged, green already recorded, yellow recorded smaller or to look at), with a drawn mark for anyone who
  cannot tell the colours apart. White walls, an ink top bar, wide Archivo for headlines and money (self-hosted;
  bundled in the iPhone app under its OFL licence), the money still claimed in a strip with sticker counts, each
  room's stickers beside its name, and blue kept for anything that leaves the device.
- The start page is now a product page: a short headline and one sentence, the sample button, and beside them a live
  demo of three sample lines being checked (scan, sticker, earlier words, the money still claimed). Below it, three
  steps from PDF to a signed list, the deposit-dispute figure, and the drop zone for your own reports. A slow dot
  field drifts behind the hero, on the web and the iPhone app, and lines being checked carry a turning scan ring.
- The landing demo now uses the sample flat's real photos: the earlier report's photo beside the check-out photo of
  the same spot, with the sticker landing on the check-out photo and the money changing. Plainer wording for tenants
  and landlords on the landing page and in the iPhone app (no browser or model names on the main screens), and more
  motion in the iPhone app: rolling numbers, rows that rise in, floating stickers, a sliding agree/dispute pill and
  haptics on signing.
- A logo: a green verdict sticker with its corner peeling back. On the web it links home and peels on hover; it is
  the favicon and the new app icon. The landing page has a code box, so a shared review opens from the website too.
  The iPhone app goes dark (near-black, glowing stickers, white controls), shows the logo, accepts codes typed with
  spaces or hyphens, and pauses its background motion while you type.
- The website goes dark too, matching the iPhone app: near-black, glowing stickers, glass-edged panels, a
  translucent top bar, and a green-tinted spotlight drifting over the dot field.
