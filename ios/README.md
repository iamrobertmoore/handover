# Handover for iPhone

**Install it from TestFlight: https://testflight.apple.com/join/RB77R1tm** (any iPhone; Apple's on-device model needs Apple Intelligence, iPhone 15 Pro or later). The steps below build it from source with a free Apple account instead.

The second half of a Handover review. One party checks a check-out report in Chrome and shares the review as text.
The other party opens it here, gets a second reading of each line from the iPhone's own on-device model, agrees or
disputes each line, and signs. When both parties have signed, the review is closed.

## What it does

- **Open a review** by its 12-character code, a `https://gethandover.vercel.app/r/CODE` link, or a
  `handover://r/CODE` link (add `?party=tenant` or `?party=landlord` to skip the choice).
- **Read the review live.** Lines are grouped by room. A mark an earlier record already had is struck through in
  pencil, with the earlier words and where they come from. A mark an earlier record had only in a smaller form
  ("hairline crack", "light grease", 2x holes where there are now 3x) is not struck: it shows as "Recorded before,
  but smaller" in amber, with the reason code kept it open. Changes from the other party appear as they happen.
- **See the money.** Where the review proposes a deduction for a line, the line shows it, struck through when an
  earlier record already has the mark. The top of the review gives the total proposed and how much of it is for
  marks already recorded; the signing box shows what both parties have agreed so far, what was dropped as already
  recorded, and what is disputed and left for the deposit scheme. When the review carries the deposit, the signing
  box also shows where it would go (and, once both have signed, where it goes): back to the tenant, to the landlord,
  and held for the deposit scheme. The deposit is part of what each party signs.
- **Check on this iPhone.** Each line is asked again on the phone, with the same prompt and the same answer shape
  as Chrome, through Firebase AI Logic's on-device model (Apple Foundation Models). Code then checks the answer the
  same way the web app does: a line only counts as already recorded if the quoted words really are in one of its
  earlier records and name the same kind of mark, the earlier sentence it comes from does not put the mark in a
  different place (a socket against a door, high level against the skirting), and that sentence does not describe
  the mark as smaller, lighter or fewer than the check-out does. A different place sends the line to a person. When no earlier record mentions that kind of mark at all,
  code settles the line and no model is asked. Both readings are shown side by side.
- **Nothing leaves the phone without your yes.** "Double-check on my iPhone" uses Apple's model on its own (Firebase AI
  Logic's on-device-only mode), so it can never reach the cloud; each call is written to the shared ledger with 0
  characters sent. When Apple's model is not available, or gave no answer for a line, the line offers "Ask Gemini in
  the cloud". That opens a consent sheet with the exact words that would be sent and their length, as the web app's
  does: "Send these words" or "Keep it on this iPhone". Only after Send does the app build Firebase AI Logic's hybrid
  model (Apple's model first, `gemini-3.5-flash-lite` on the Agent Platform backend at `global` second), so the SDK's
  automatic fallback can only happen inside a consented ask.
- **Where each double-check ran, as the SDK reported it.** Every second opinion stores `where` (`"on_device"` or
  `"cloud"`) and `model`, both read from the SDK's response (`rawResponse.modelVersion`), never from which button was
  pressed. Each line shows a small badge: "Apple on-device model", or "Gemini in the cloud (gemini-3.5-flash-lite)"
  with the model name the response gave. A line code settled says "Settled by code on this iPhone, no model asked". A
  cloud answer is also shown in blue as "Your iPhone, via Gemini in the cloud with your consent", and its ledger entry
  records the party who consented and the characters sent. If Apple's model answers a consented ask after all, the
  line is stored as on the device and the ledger records 0 characters sent. A review both parties signed is closed, so
  it offers no cloud ask.
- **Agree, dispute and sign.** Signing needs a view on every line. On a line already recorded (struck through) the
  choice reads "Agree: drop" or "Dispute: charge"; on any other line "Agree: charge" or "Dispute". The other party's
  view is said in the same words ("landlord says drop", "tenant disputes"). The stored values stay `agree` and
  `dispute`. A signature cannot be taken back.
- **Write my case.** On a disputed line with money on it, each party can have a short statement for the deposit
  scheme written. Code writes it from the reports and states the party's position; Apple's on-device model writes at
  most two sentences (why the two clerks' words describe the same mark, and the party's own reason), reusing the line's
  "Why it's the same mark" when it has one. Code checks each sentence as the web app does (`Core/CaseWriter.swift`):
  quotes in the reports, quoted words from both descriptions, no new numbers, no side, money or invented papers;
  two tries, then it is left out. Without Apple's model, Gemini in the cloud is asked only after the consent sheet. The party can
  edit, save or discard the draft; a saved case is signed as a `case` row of their statement, and the ledger records
  "write case".
- **The signing key stays on this iPhone.** On a real iPhone with a Secure Enclave the key is made inside it and
  never leaves it. Where there is none, and always in the simulator, it is a P-256 key kept in the Keychain for this
  device only (`kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`, never synchronised), so it cannot travel to
  another device through iCloud Keychain or a backup. A key an earlier build stored without those settings is moved
  to them the first time it is read, and stays the same key.

## Run it

You need a Mac with Xcode 26 or later, and for the on-device model an iPhone 15 Pro, any iPhone 16 or 17, or later,
on iOS 26 with Apple Intelligence turned on (Settings, Apple Intelligence and Siri). On other phones the app still opens
reviews, records views and signs; the on-device check is greyed out (except for lines code settles alone) and each line
offers Gemini in the cloud with consent. In the simulator Apple's model reports ready but cannot answer, because the
simulator lacks the model Apple uses for its safety check, so the app treats the simulator as having no on-device model.

Cloud asks need App Check, which is enforced for Firebase AI Logic. Development builds use App Check's debug provider,
in the simulator and on a phone. On first launch it prints `App Check debug token: '...'` in the console; register that
token for the iOS app (Firebase console, App Check, Apps, Manage debug tokens) and keep it out of git. To reuse a token
you already registered, set `AppCheckDebugToken` in the scheme's Run environment (your local scheme, not the shared
one). Release builds, including the TestFlight build, use App Attest: the entitlement is in
`Handover/Handover-Release.entitlements` (Release only, because a free Personal Team can't sign it), and App Attest is
registered for the app in App Check. Building Release yourself needs a paid Apple Developer Program team.

The app asks Apple's model with the permissive content-transformation guardrails. With the default guardrails,
clerk notes about cracks, burns or mould are refused as possibly unsafe before any answer comes back. Code still
checks every quote against the earlier record before it counts.

1. Open `ios/Handover.xcodeproj` in Xcode. Swift Package Manager fetches the Firebase SDK the first time.
2. Add your Firebase config: in the Firebase console, register an iOS app with bundle id
   `dev.robertmoore.handover` (or change the bundle id in `project.yml` and the target settings), download its
   `GoogleService-Info.plist` and put it at `ios/Handover/GoogleService-Info.plist`. It is ignored by git.
   `GoogleService-Info.example.plist` shows the shape. Without the file the app builds and says what is missing.
3. Select the Handover target, Signing and Capabilities, and pick your team.
4. Plug in the iPhone, choose it as the run destination, and press Run.
5. In Chrome, share a review from the web app and enter its code on the phone.

The Firestore rules the app relies on are in `../firestore.rules`: a review can be read by anyone holding its code,
the lines never change, and only stances, signatures, second readings, ledger entries and each party's cases (frozen
once that party signs) can be added.

## Try it without a code

On the first screen, **No code? Try the sample flat** makes you your own copy of the made-up sample flat's review
(shared as the landlord, from the web app's recorded run) and opens it as the tenant. The template it copies is a
review like any other; only what the landlord shared is copied, so nobody else's answers or signatures come with it
([Handover/Core/SampleCopy.swift](Handover/Core/SampleCopy.swift)).

## Install on your own iPhone with a free Apple account

No paid Apple Developer Program membership is needed to put the app on your own phone.

1. Install Xcode 26 or later on a Mac, and open `ios/Handover.xcodeproj` (with the Firebase config from step 2 above).
2. In Xcode, Settings, Accounts, sign in with your Apple ID. Xcode makes a free "Personal Team" for it.
3. Select the Handover target, Signing and Capabilities, and set Team to your Personal Team. If Xcode says the bundle
   id is taken, change `dev.robertmoore.handover` to one of your own (and register that id in Firebase).
4. Plug the iPhone in with a cable, unlock it, tap Trust on the phone, choose it as the run destination, and press Run.
5. The first time, iOS asks you to turn on Developer Mode (Settings, Privacy and Security, Developer Mode). The phone
   restarts; confirm it when it is back.
6. If iOS will not open the app, trust your developer certificate: Settings, General, VPN and Device Management, your
   Apple ID, Trust.

With a free account the app stops opening after 7 days. Press Run in Xcode again to reinstall it for another 7 days;
your reviews live in Firestore, so nothing is lost.

The app needs iOS 26.0 or later (the deployment target in `project.yml`). Apple's on-device model, which does the
double-check and writes a case's sentences on the phone, also needs an iPhone 15 Pro or later (iPhone 15 Pro, 15 Pro
Max, any iPhone 16 or 17) with Apple Intelligence turned on (Settings, Apple Intelligence and Siri) and its model
downloaded. On any other iPhone running iOS 26 the app still opens reviews, records views and signs; where a line needs
a model (a double-check, or a sentence for a case), it offers Gemini in the cloud, with your consent.

## Tests

```sh
xcodebuild -scheme Handover -destination 'platform=iOS Simulator,name=iPhone 17' test
```

- `EarlierCheckTests` repeats the cases from the web app's `text.test.ts` and `review.test.ts` that apply here.
- `CloudConsentTests` drives the cloud ask with fake models: nothing is asked or written without consent, Send asks
  once with exactly the words shown, and a cloud answer is recorded with `where`, `model`, `consentBy` and `sent`. A
  fake that reports Gemini's `modelVersion` is stored as the cloud; one that reports Apple's is stored as on the device
  with 0 characters sent. It also checks the badge and the Agree / Dispute words. No test reaches the real cloud.
- `CaseWriterTests` runs every check, statement and prompt in `../fixtures/case-checks.json`, the file the web app's
  tests use, and must match them word for word; it also drafts with fake models (two tries, reuse of the line's
  sentence, no consent no cloud). `StatementTests` builds the `withCases` statements byte for byte and checks their
  signatures.
- `KeychainTests` checks the signing key's Keychain item is device-only and not synchronised, and that an item stored
  the old way (or synchronised) is moved to those settings with the same key.
- `ParityTests` compares the Swift port with answers the web app's TypeScript gave on the same inputs: the prompt
  byte for byte, the quote check (with and without the line's words), the words for each kind of mark (840 cases),
  the size check (`worseThan`, including "light switch" and counts like 3x against 2x), the earlier sentence it reads
  (`sentenceWith`), the place check (`differentPlace`) and the code pre-check. To refresh
  the answers after changing `src/ai/text.ts`, run `node ios/scripts/make-parity.mjs` from the repo folder.
- `SignFlowUITests` drives the app against a real shared review: open by code, take a view on every line and sign,
  as the tenant and then the landlord, then open by link. It is skipped unless you pass a review code, so a plain
  test run never writes to Firestore. Use a fresh review shared from the web app's sample flat (see Filming), since
  the test signs it and closes it:

```sh
TEST_RUNNER_REVIEW_CODE=<code> xcodebuild -scheme Handover -destination 'platform=iOS Simulator,name=iPhone 17' test
```

## Filming

Film only a review shared from the web app, never one written by hand. A hand-made review can put the check-out's own
words in as the earlier record, which shows the opposite of what Handover does: the same mark found in an earlier
record written in different words.

1. In Chrome, open the web app and choose "Try a sample flat" (or "Or watch a recorded run").
2. When the check finishes, press "Share with the other party", read the text, and press "Share these lines".
3. Open the code or link it gives on the iPhone, as the other party.
4. Make a new one for each take that signs, because a review both parties signed is closed.

## Project layout

- `project.yml` is the XcodeGen spec; `Handover.xcodeproj` is generated from it and committed, so XcodeGen is only
  needed to change the project (`xcodegen generate`).
- `Handover/Core`: the ports of the web app's checks (`EarlierCheck.swift`, `MarkWords.swift`) and the shared
  review document (`SharedReview.swift`).
- `Handover/AI/OnDeviceModel.swift`: the one place the app talks to a model: on-device only, or the hybrid model
  inside a consented cloud ask.
- `Handover/AppCheckSetup.swift`: which App Check provider the app uses (debug for development builds; App Attest, wired
  but not switched on, for Release).
- `Handover/Views/CloudConsentSheet.swift`: the consent sheet.
- `Handover/Data/ReviewStore.swift`: the Firestore listener and the five kinds of change.
- `Handover/Views`: the screens, in the web app's colours: green only for what an earlier record already had, red
  for what still counts, yellow for smaller or to look at, blue only for anything that leaves the device. Where an
  answer ran on the device is said in plain grey.
