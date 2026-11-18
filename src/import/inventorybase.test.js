import { parseInventoryBase } from './inventorybase';
import { COL, doc, footer, inventoryHeader, newPage } from './synthetic';
const IN = COL.checkIn + 2;
const OUT = COL.checkOut + 2;
const NAME = COL.item + 2;
const REF = COL.ref + 2;
const GALLERY = 'https://my.inventorybase.com/generate/task/abc/gallery#attachment-';
function cover() {
    return newPage(1)
        .text('Check Out:', 370, 364, 18)
        .text('1 Example Street', 363, 321, 11)
        .text('Check In completed on: 03/04/2029', 324, 206, 11)
        .text('Check Out completed on: 01/02/2030', 319, 189, 11);
}
/** A kitchen table: two items, one wrapped cell, one "As Check In +" cell with a gap. */
function kitchenPage(n = 2) {
    const b = inventoryHeader(newPage(n), 476, 'SCULLERY');
    b.row(451, [[REF, '10.1']], 11)
        .row(449, [[NAME, 'Pantry door'], [IN, 'Two hooks fitted.']])
        .text('Paint scuffed at handle height.', IN, 433)
        .row(449, [[OUT, 'As Check In +']])
        .text('Hairline crack to the lower panel.', OUT, 417);
    b.row(380, [[REF, '10.2']], 11)
        .row(378, [[NAME, 'Larder shelving']])
        .lines(IN, 378, ['Faint ring marks across the lower shelf near', 'the hinge side.'])
        .row(378, [[OUT, 'As Check In +'], [OUT + 75, 'with fresh scratches']]);
    return footer(b, n - 1, 9);
}
describe('InventoryBase parser', () => {
    it('reads the cover: kind, dates and a title', () => {
        const report = parseInventoryBase(doc([cover(), kitchenPage()]));
        expect(report.format).toBe('inventorybase');
        expect(report.kind).toBe('check_out');
        expect(report.checkInDate).toBe('2029-04-03');
        expect(report.checkOutDate).toBe('2030-02-01');
        expect(report.title).toBe('Check Out: 1 Example Street');
    });
    it('turns an ALL-CAPS heading above a Ref header into a room numbered by its item refs', () => {
        const report = parseInventoryBase(doc([cover(), kitchenPage()]));
        expect(report.rooms.map((r) => [r.ref, r.name])).toEqual([['10', 'SCULLERY']]);
        expect(report.rooms[0].items.map((i) => [i.ref, i.name])).toEqual([
            ['10.1', 'Pantry door'],
            ['10.2', 'Larder shelving'],
        ]);
    });
    it('starts a second room when a new heading and header appear on the same page', () => {
        const b = kitchenPage();
        inventoryHeader(b, 300, 'BOOT ROOM');
        b.row(275, [[REF, '11.1']], 11).row(273, [[NAME, 'Coat pegs'], [IN, 'Six pegs, one loose.'], [OUT, 'As Check In']]);
        const report = parseInventoryBase(doc([cover(), b]));
        expect(report.rooms.map((r) => r.name)).toEqual(['SCULLERY', 'BOOT ROOM']);
        expect(report.rooms[1].items).toEqual([{ ref: '11.1', name: 'Coat pegs', atCheckIn: 'Six pegs, one loose.', atCheckOut: 'As Check In' }]);
    });
    it('merges a multi-line cell into one item, joining wrapped lines and keeping real breaks', () => {
        const [door, shelving] = parseInventoryBase(doc([cover(), kitchenPage()])).rooms[0].items;
        expect(door.atCheckIn).toBe('Two hooks fitted.\nPaint scuffed at handle height.');
        expect(shelving.atCheckIn).toBe('Faint ring marks across the lower shelf near the hinge side.');
    });
    it('keeps "As Check In +" continuations with their item, below a gap or on the same line', () => {
        const [door, shelving] = parseInventoryBase(doc([cover(), kitchenPage()])).rooms[0].items;
        expect(door.atCheckOut).toBe('As Check In +\nHairline crack to the lower panel.');
        expect(shelving.atCheckOut).toBe('As Check In + with fresh scratches');
    });
    it('joins a wrapped item name with spaces', () => {
        const b = inventoryHeader(newPage(2), 476, 'SCULLERY');
        b.row(451, [[REF, '10.1']], 11).lines(NAME, 449, ['Additional items at', 'Check Out']).row(449, [[IN, 'None'], [OUT, 'One crate']]);
        expect(parseInventoryBase(doc([cover(), b])).rooms[0].items[0].name).toBe('Additional items at Check Out');
    });
    it('continues a cell and the room on the next page when there is no new header', () => {
        const first = kitchenPage();
        first.row(120, [[REF, '10.3']], 11).row(118, [[NAME, 'Window'], [IN, 'Clean.'], [OUT, 'Small chip to the sill.']]);
        const second = footer(newPage(3), 2, 9);
        second.text('Latch stiff.', OUT, 508);
        second.row(480, [[REF, '10.4']], 11).row(478, [[NAME, 'Blind'], [IN, 'Working.'], [OUT, 'As Check In']]);
        const room = parseInventoryBase(doc([cover(), first, second])).rooms[0];
        expect(room.items.map((i) => i.ref)).toEqual(['10.1', '10.2', '10.3', '10.4']);
        expect(room.items[2].atCheckOut).toBe('Small chip to the sill.\nLatch stiff.');
    });
    it('keeps sub-item refs such as 10.2.1 as their own items', () => {
        const b = kitchenPage();
        b.row(300, [[REF, '10.2.1']], 11).row(298, [[NAME, '-'], [IN, 'Not present'], [OUT, 'Spare shelf left on floor.']]);
        const items = parseInventoryBase(doc([cover(), b])).rooms[0].items;
        expect(items[2]).toEqual({ ref: '10.2.1', name: '-', atCheckIn: 'Not present', atCheckOut: 'Spare shelf left on floor.' });
    });
    it('folds extra columns into the item name', () => {
        const b = newPage(2).text('UTILITIES', 390, 504, 14);
        b.row(476, [[56, 'Ref'], [90, 'Name'], [230, 'Serial & Location'], [440, 'Reading at Check In'], [614, 'Reading at Check Out']], 11);
        b.row(451, [[58, '1.1']], 11).row(449, [[92, 'Water'], [232, 'Serial: QX-1'], [442, 'Reading: 10'], [616, 'Reading: 12']]);
        b.text('Location: under sink', 232, 433);
        const item = parseInventoryBase(doc([cover(), b])).rooms[0].items[0];
        expect(item).toEqual({ ref: '1.1', name: 'Water: Serial: QX-1 Location: under sink', atCheckIn: 'Reading: 10', atCheckOut: 'Reading: 12' });
    });
    it('does not let page footers, captions or closing terms leak into the last item', () => {
        const b = kitchenPage();
        b.image(53, 140, 237, 165).text('Ref #10', 160, 127, 9.7);
        const terms = footer(newPage(3), 2, 9);
        terms.text('TERMS AND CONDITIONS', 337, 510, 13.5);
        terms.text('Comments must reach us within seven days of receiving this report or it stands as written.', 57, 480, 9);
        const report = parseInventoryBase(doc([cover(), b, terms]));
        const last = report.rooms[0].items[1];
        expect(last.atCheckIn).toBe('Faint ring marks across the lower shelf near the hinge side.');
        expect(last.atCheckOut).toBe('As Check In + with fresh scratches');
    });
});
describe('InventoryBase photos', () => {
    function photoPage() {
        const b = footer(newPage(3), 2, 9);
        const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
        // Item photo: image, caption under it, link around both.
        b.image(53, 140, 237, 165, { objectRef: '20R', bytes: jpeg, mimeType: 'image/jpeg' })
            .text('Ref #10.2', 150, 127, 9.7)
            .link(53, 121, 237, 183, `${GALLERY}111`);
        // Room photo.
        b.image(298, 140, 237, 165, { objectRef: '21R', bytes: jpeg, mimeType: 'image/jpeg' })
            .text('Ref #10', 400, 127, 9.7)
            .link(298, 121, 237, 183, `${GALLERY}112`);
        // Link-only photo: no image drawn, just the link box and its caption.
        b.text('Ref #10.1', 640, 127, 9.7).link(543, 121, 237, 183, `${GALLERY}113`);
        return b;
    }
    it('maps a "Ref #10.2" caption to item 10.2 in room 10, keeping bytes and the link', () => {
        const room = parseInventoryBase(doc([cover(), kitchenPage(), photoPage()])).rooms[0];
        const photo = room.photos.find((p) => p.ref === '10.2');
        expect(photo).toMatchObject({ page: 3, mimeType: 'image/jpeg', url: `${GALLERY}111` });
        expect(photo?.bytes).toEqual(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]));
    });
    it('keeps room-level refs ("Ref #10") on the room', () => {
        const room = parseInventoryBase(doc([cover(), kitchenPage(), photoPage()])).rooms[0];
        expect(room.photos.filter((p) => p.ref === '10').map((p) => p.url)).toEqual([`${GALLERY}112`]);
    });
    it('turns a link with no image into a link-only photo', () => {
        const room = parseInventoryBase(doc([cover(), kitchenPage(), photoPage()])).rooms[0];
        const linkOnly = room.photos.find((p) => p.ref === '10.1');
        expect(linkOnly).toMatchObject({ url: `${GALLERY}113`, page: 3 });
        expect(linkOnly?.bytes).toBeUndefined();
    });
    it('keeps uncaptioned images and photos for unknown rooms in unplaced, with warnings', () => {
        const c = cover().image(330, 455, 176, 97, { objectRef: '5R' });
        const strays = footer(newPage(4), 3, 9).image(53, 140, 237, 165).text('Ref #42.1', 150, 127, 9.7);
        const report = parseInventoryBase(doc([c, kitchenPage(), photoPage(), strays]));
        expect(report.unplaced.map((p) => [p.page, p.ref])).toEqual([
            [1, null],
            [4, '42.1'],
        ]);
        expect(report.warnings.join(' ')).toMatch(/no "Ref #" caption/);
        expect(report.warnings.join(' ')).toMatch(/room that is not in the report/);
    });
    it('pairs each caption with the photo directly above it when photos are stacked', () => {
        const b = footer(newPage(3), 2, 9);
        b.image(53, 350, 237, 165).text('Ref #10.1', 150, 337, 9.7);
        b.image(53, 150, 237, 165).text('Ref #10.2', 150, 137, 9.7);
        const photos = parseInventoryBase(doc([cover(), kitchenPage(), b])).rooms[0].photos;
        expect(photos.map((p) => p.ref)).toEqual(['10.1', '10.2']);
    });
});
