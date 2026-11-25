# Handover for iPhone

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
  automatic fallback can only happen inside a consented ask. The response says which model answered: a cloud answer is
  stored with `where: "cloud"` and shown in blue as "Your iPhone, via Gemini in the cloud with your consent", and its
  ledger entry records the party who consented and the characters sent. A review both parties signed is closed, so it
  offers no cloud ask.
- **Agree, dispute and sign.** Signing needs a view on every line. A signature cannot be taken back.

## Run it

You need a Mac with Xcode 26 or later, and for the on-device model an iPhone 15 Pro, any iPhone 16 or 17, or later,
on iOS 26 with Apple Intelligence turned on (Settings, Apple Intelligence and Siri). On other phones the app still opens
reviews, records views and signs; the on-device check is greyed out (except for lines code settles alone) and each line
offers Gemini in the cloud with consent. In the simulator Apple's model reports ready but cannot answer, because the
simulator lacks the model Apple uses for its safety check, so the app treats the simulator as having no on-device model.

Cloud asks need App Check, which is enforced for Firebase AI Logic. The simulator uses App Check's debug provider: on
first launch it prints `App Check debug token: '...'` in the console. Register that token for the iOS app (Firebase
console, App Check, Apps, Manage debug tokens) and keep it out of git. A real iPhone uses App Attest, which needs a paid
Apple Developer Program team, the App Attest capability on the target and App Attest registered for the app in App
Check. On a Personal Team, a Debug build can instead use a registered debug token: set `AppCheckDebugToken` in the
scheme's Run environment (your local scheme, not the shared one). Release builds always use App Attest.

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
the lines never change, and only stances, signatures, second readings and ledger entries can be added.

## Tests

```sh
xcodebuild -scheme Handover -destination 'platform=iOS Simulator,name=iPhone 17' test
```

- `EarlierCheckTests` repeats the cases from the web app's `text.test.ts` and `review.test.ts` that apply here.
- `CloudConsentTests` drives the cloud ask with fake models: nothing is asked or written without consent, Send asks
  once with exactly the words shown, and a cloud answer is recorded with `where`, `consentBy` and `sent`. No test
  reaches the real cloud.
- `ParityTests` compares the Swift port with answers the web app's TypeScript gave on the same inputs: the prompt
  byte for byte, the quote check (with and without the line's words), the words for each kind of mark (840 cases),
  the size check (`worseThan`, including "light switch" and counts like 3x against 2x), the earlier sentence it reads
  (`sentenceWith`), the place check (`differentPlace`) and the code pre-check. To refresh
  the answers after changing `src/ai/text.ts`, run `node ios/scripts/make-parity.mjs` from the repo folder.
- `SignFlowUITests` drives the app against a real shared review: open by code, take a view on every line and sign,
  as the tenant and then the landlord, then open by link. It is skipped unless you pass a review code, so a plain
  test run never writes to Firestore:

```sh
python3 ios/scripts/make-test-review.py        # prints a new code, needs a gcloud login with access to the project
TEST_RUNNER_REVIEW_CODE=<code> xcodebuild -scheme Handover -destination 'platform=iOS Simulator,name=iPhone 17' test
```

## Project layout

- `project.yml` is the XcodeGen spec; `Handover.xcodeproj` is generated from it and committed, so XcodeGen is only
  needed to change the project (`xcodegen generate`).
- `Handover/Core`: the ports of the web app's checks (`EarlierCheck.swift`, `MarkWords.swift`) and the shared
  review document (`SharedReview.swift`).
- `Handover/AI/OnDeviceModel.swift`: the one place the app talks to a model: on-device only, or the hybrid model
  inside a consented cloud ask.
- `Handover/AppCheckSetup.swift`: which App Check provider the app uses (debug in the simulator, App Attest on a phone).
- `Handover/Views/CloudConsentSheet.swift`: the consent sheet.
- `Handover/Data/ReviewStore.swift`: the Firestore listener and the four kinds of change.
- `Handover/Views`: the screens, in the web app's colours: paper, pencil for what an earlier record already had, a
  red stamp for what still counts, amber for anything that left a device, green for what stayed on it.
