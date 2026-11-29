// Writes public/sample/report-2024.html: the made-up sample's 2024 report (SAMPLE_EARLIER) laid out like a clerk's
// printed report, A4, three inventory pages and one terms page. It is printed and photographed for the photo sample,
// and rendered to the JPGs in public/sample/ (scripts/sample-report-pages.py). Run: node scripts/sample-report.ts
import { writeFileSync } from 'node:fs';
import { SAMPLE_EARLIER } from '../src/app/sample.ts';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const r = SAMPLE_EARLIER;
const day = (iso: string | null) => (iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '');
// Rooms per page: four items a page, so each page is a clean, well-spaced table.
const PAGES = [['3', '4'], ['5', '6'], ['8', '9', '10']];
const TOTAL = PAGES.length + 1;

const head = (n: number) => `
  <header>
    <div class="firm"><b>Sample Inventory Co.</b><span>Independent inventory clerks</span></div>
    <div class="doc"><b>Check-Out Report</b><span>Sample flat, Flat 2</span></div>
  </header>
  <div class="dates"><span><b>Check-in:</b> ${day(r.checkInDate)}</span><span><b>Check-out:</b> ${day(r.checkOutDate)}</span><span>Page ${n} of ${TOTAL}</span></div>`;
const foot = `<footer>Made-up sample report for the Handover demo. Not a real property, tenant or clerk.</footer>`;

const table = (refs: string[]) => {
  const rows = refs
    .map((ref) => r.rooms.find((x) => x.ref === ref)!)
    .map(
      (room) =>
        `<tr class="room"><td>${room.ref}</td><td colspan="3">${esc(room.name)}</td></tr>` +
        room.items.map((i) => `<tr><td>${i.ref}</td><td>${esc(i.name)}</td><td>${esc(i.atCheckIn)}</td><td>${esc(i.atCheckOut)}</td></tr>`).join(''),
    )
    .join('');
  return `<table><thead><tr><th>Ref</th><th>Item</th><th>Condition at check-in</th><th>Condition at check-out</th></tr></thead><tbody>${rows}</tbody></table>`;
};

const terms = `
  <h2>Terms and conditions</h2>
  <p>1. This report records the contents and condition of the property at the dates shown. It is not a structural survey
  and does not test appliances, electrics, plumbing or gas installations.</p>
  <p>2. Descriptions such as walls, ceilings, carpets, floors, doors and fittings are given as seen on the day, in
  natural light where possible. Items not listed were not inspected.</p>
  <p>3. The tenant should tell the landlord or agent in writing of any error or omission within seven days of receiving
  this report, after which it will be taken as an accurate record.</p>
  <p>4. Fair wear and tear is allowed for under the tenancy agreement. The clerk does not decide liability for any
  change in condition; that is for the parties or, if they cannot agree, the deposit protection scheme.</p>
  <p>5. Photographs form part of this report and are held by the clerk for six years.</p>
  <p>6. Signed on behalf of Sample Inventory Co. ______________________ &nbsp; Date ____________</p>`;

const pages = [...PAGES.map((refs, i) => `<section class="page">${head(i + 1)}${table(refs)}${foot}</section>`), `<section class="page">${head(TOTAL)}${terms}${foot}</section>`];

writeFileSync(
  'public/sample/report-2024.html',
  `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sample check-out report, 2024 (made up)</title>
<style>
@page { size: A4; margin: 0; }
* { box-sizing: border-box; }
body { margin: 0; background: #888; font: 11pt/1.4 Helvetica, Arial, sans-serif; color: #111; }
.page { width: 210mm; height: 297mm; padding: 16mm 15mm 14mm; margin: 8mm auto; background: #fff; position: relative; page-break-after: always; }
@media print { body { background: #fff; } .page { margin: 0; } }
header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2.5pt solid #1d3b5c; padding-bottom: 4mm; }
header b { display: block; font-size: 16pt; color: #1d3b5c; } header span { font-size: 9.5pt; color: #444; }
.doc { text-align: right; }
.dates { display: flex; justify-content: space-between; margin: 4mm 0 7mm; font-size: 10.5pt; }
table { width: 100%; border-collapse: collapse; font-size: 11.5pt; }
th, td { border: 0.8pt solid #555; padding: 3.2mm 2.6mm; text-align: left; vertical-align: top; }
th { background: #1d3b5c; color: #fff; font-weight: 700; white-space: nowrap; font-size: 10.5pt; }
th:nth-child(1), td:nth-child(1) { width: 12mm; } th:nth-child(2), td:nth-child(2) { width: 32mm; }
tr.room td { background: #e4e9ef; font-weight: 700; font-size: 12pt; }
h2 { color: #1d3b5c; font-size: 15pt; } p { font-size: 10.5pt; margin: 0 0 4mm; }
footer { position: absolute; bottom: 9mm; left: 15mm; right: 15mm; font-size: 8.5pt; color: #666; border-top: 0.6pt solid #aaa; padding-top: 2mm; }
</style></head><body>${pages.join('\n')}</body></html>\n`,
);
console.log(`wrote public/sample/report-2024.html, ${pages.length} pages`);
