import { parseISurvey } from './isurvey';
import { doc, newPage } from './synthetic';
const W = 595;
const H = 842;
function page(n) {
    return newPage(n, W, H)
        .row(817, [[17, '01-02-2030'], [82, '1 Example Street']], 10)
        .row(26, [[31, 'Tenant Initials ..........'], [527, `Page ${n}/4`]], 8);
}
function survey() {
    const cover = page(1).text('Check-Out Report', 200, 700, 16).text('for', 200, 680, 12).text('1 Example Street', 200, 660, 12).text('Date of Report', 200, 600, 12).text('07/March/2030', 200, 585, 12);
    const room = page(2).text('1: Garden Room', 20, 782, 14).image(41, 578, 135, 180, { objectRef: '30R' }).image(230, 578, 135, 180, { objectRef: '31R' });
    const items = page(3)
        .text('1.1 Door', 20, 793, 10)
        .row(775, [[20, 'Blue']], 10)
        .text('Good Overall - sound', 147, 776.5, 10)
        .text('1.2 Wall', 20, 745, 10)
        .row(727, [[20, 'White']], 10)
        .text('Good - minor marks', 147, 728, 10)
        .row(606, [[60, 'Element'], [145, 'Element Description'], [315, 'Observations (Check-Out)']], 10)
        .row(589, [[17, '1.2.1'], [60, 'Wall'], [315, 'Pencil marks beside the window frame on the left and right']], 10)
        .text('of the sill.', 315, 572, 10)
        .text('Hook left in place.', 315, 555, 10)
        // Observation photo with its multi-line caption.
        .image(41, 312, 135, 180, { objectRef: '32R' })
        .text('1.2.1 Pencil marks', 44, 299, 10)
        .text('beside the window', 44, 287, 10)
        .text('2: Store', 20, 250, 14)
        .text('2.1 Shelf', 20, 220, 10)
        .row(202, [[20, 'Pine']], 10)
        .text('Good Overall - sound', 147, 203, 10);
    const summary = page(4).text('OBSERVATIONS SUMMARY (Check-Out)', 17, 782, 20).image(41, 500, 135, 180, { objectRef: '33R' }).text('1.2.1 Pencil marks', 44, 487, 10);
    return doc([cover, room, items, summary], { title: 'iSurvey PDF Report' });
}
describe('iSurvey parser', () => {
    it('reads numbered rooms, the report kind and the single report date', () => {
        const report = parseISurvey(survey());
        expect(report.kind).toBe('check_out');
        expect(report.checkOutDate).toBe('2030-03-07');
        expect(report.title).toBe('Check-Out Report: 1 Example Street');
        expect(report.rooms.map((r) => [r.ref, r.name])).toEqual([
            ['1', 'Garden Room'],
            ['2', 'Store'],
        ]);
    });
    it('reads items with their description and condition into the check-out column', () => {
        const [door, wall] = parseISurvey(survey()).rooms[0].items;
        expect(door).toEqual({ ref: '1.1', name: 'Door: Blue', atCheckIn: '', atCheckOut: 'Good Overall - sound' });
        expect(wall.name).toBe('Wall: White');
    });
    it('reads observation rows as sub-items, joining wrapped lines and keeping breaks', () => {
        const observation = parseISurvey(survey()).rooms[0].items[2];
        expect(observation).toEqual({
            ref: '1.2.1',
            name: 'Wall',
            atCheckIn: '',
            atCheckOut: 'Pencil marks beside the window frame on the left and right of the sill.\nHook left in place.',
        });
    });
    it('places uncaptioned room photos on the room and captioned ones on their observation', () => {
        const room = parseISurvey(survey()).rooms[0];
        expect(room.photos.map((p) => [p.page, p.ref])).toEqual([
            [2, '1'],
            [2, '1'],
            [3, '1.2.1'],
        ]);
    });
    it('keeps captions out of item text and the closing summary out of the rooms', () => {
        const report = parseISurvey(survey());
        const text = report.rooms.flatMap((r) => r.items.map((i) => i.atCheckOut)).join(' ');
        expect(text).not.toMatch(/Pencil marks\n|beside the window$/);
        expect(report.rooms[1].items).toEqual([{ ref: '2.1', name: 'Shelf: Pine', atCheckIn: '', atCheckOut: 'Good Overall - sound' }]);
        expect(report.unplaced.map((p) => [p.page, p.ref])).toEqual([[4, '1.2.1']]);
    });
});
