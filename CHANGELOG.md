# Changelog

## Unreleased

- Closed vocabulary for rooms, items and marks, and the JSON schema the model must answer in.
- Escalation rules: schema failure or timeout, two on-device reads disagreeing on a firm mark, and a flagged item
  with no marks. Each rule has a plain-words explanation for the ledger.
- Check-out diff by room and item, with photo evidence for every new mark.
- Per-room ledger of what stayed on the device and what was sent with consent.
- Tests and CI.
- On-device reader: two timed passes through Firebase AI Logic, runaway answers aborted.
- Clerk report import in the browser (pdf.js): InventoryBase reports item by item with photo captions and gallery
  links to full-size originals; iSurvey and Word exports by room. Unrecognised files keep every photo.
