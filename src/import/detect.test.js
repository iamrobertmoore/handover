import { detectFormat } from './detect';
import { importDocument } from './importer';
import { COL, doc, footer, inventoryHeader, newPage } from './synthetic';
function inventoryBaseDoc() {
    const b = inventoryHeader(newPage(1), 476, 'SCULLERY');
    b.row(451, [[COL.ref + 2, '1.1']], 11).row(449, [[COL.item + 2, 'Door'], [COL.checkIn + 2, 'Sound.'], [COL.checkOut + 2, 'As Check In']]);
    b.image(53, 140, 237, 165).text('Ref #1.1', 150, 127, 9.7).link(53, 121, 237, 183, 'https://my.inventorybase.com/x/gallery#attachment-1');
    b.image(298, 140, 237, 165).text('Ref #1', 400, 127, 9.7);
    return doc([footer(b, 1, 1)]);
}
function iSurveyDoc() {
    const p = newPage(1, 595, 842)
        .text('1: Garden Room', 20, 782, 14)
        .row(606, [[60, 'Element'], [145, 'Element Description'], [315, 'Observations (Check-Out)']], 10)
        .text('Page 1/2', 531, 26, 8)
        .text('Tenant Initials .........', 31, 23, 8);
    const q = newPage(2, 595, 842).text('2: Store', 20, 782, 14).text('Page 2/2', 531, 26, 8).text('Tenant Initials .........', 31, 23, 8);
    return doc([p, q], { title: 'iSurvey PDF Report' });
}
function wordDoc() {
    const p = newPage(1, 595, 842)
        .text('GARDEN ROOM', 60, 700, 12)
        .row(680, [[60, 'Room/item'], [200, 'Condition at check in'], [400, 'Condition at check out']])
        .text('PICTURES OF GARDEN ROOM AT CHECK OUT', 60, 400);
    return doc([p], { producer: 'Microsoft Word for Microsoft 365', creator: 'Microsoft Word for Microsoft 365' });
}
describe('format detection', () => {
    it('recognises InventoryBase from gallery links, "Ref #" captions and its header row', () => {
        expect(detectFormat(inventoryBaseDoc()).format).toBe('inventorybase');
    });
    it('recognises iSurvey from its metadata, numbered rooms and observation tables', () => {
        expect(detectFormat(iSurveyDoc()).format).toBe('isurvey');
    });
    it('recognises a Word export from its producer and table headings', () => {
        expect(detectFormat(wordDoc()).format).toBe('word');
    });
    it('returns unknown with a warning for anything else', () => {
        const plain = doc([newPage(1).text('Holiday lettings brochure', 100, 500)], { producer: 'Some Other Tool' });
        const detection = detectFormat(plain);
        expect(detection.format).toBe('unknown');
        expect(detection.warnings[0]).toMatch(/not one Handover recognises/);
    });
});
describe('importDocument', () => {
    it('routes InventoryBase reports to the InventoryBase parser', () => {
        const report = importDocument(inventoryBaseDoc());
        expect(report.format).toBe('inventorybase');
        expect(report.rooms[0].photos.map((p) => p.ref)).toEqual(['1.1', '1']);
    });
    it('keeps every image of an unknown report in unplaced, skipping repeated logos', () => {
        const logo = { objectRef: '9R' };
        const a = newPage(1).text('Unrecognised layout', 100, 500).image(10, 10, 50, 20, logo).image(100, 100, 200, 150, { objectRef: '10R' });
        const b = newPage(2).image(10, 10, 50, 20, logo).image(100, 100, 200, 150, { objectRef: '11R' });
        const report = importDocument(doc([a, b]));
        expect(report.format).toBe('unknown');
        expect(report.rooms).toEqual([]);
        expect(report.unplaced.map((p) => p.page)).toEqual([1, 1, 2]);
        expect(report.warnings).toHaveLength(1);
    });
});
