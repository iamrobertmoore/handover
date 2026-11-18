import { applyGallery, attachmentId, parseGalleryHtml } from './gallery';
import { PdfObjectIndex, jpegFor, parseObjectRef } from './pdfBytes';
import { encodePng } from './png';
import { findUkDate, groupLines, joinCellLines, withoutFooter } from './text';
const latin1 = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
async function deflate(data) {
    const stream = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function inflate(data) {
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}
describe('text helpers', () => {
    it('reads UK dates in the forms clerks use', () => {
        expect(findUkDate('Check In completed on: 03/04/2029')).toBe('2029-04-03');
        expect(findUkDate('5-9-2031')).toBe('2031-09-05');
        expect(findUkDate('Date of Report 07/March/2030')).toBe('2030-03-07');
        expect(findUkDate('no date here')).toBeNull();
    });
    it('drops runs on the page-number baseline', () => {
        const runs = [
            { str: 'Body', x: 50, y: 300, width: 20, height: 12 },
            { str: 'Page 2 of 9', x: 390, y: 21, width: 50, height: 9 },
            { str: '1 Example Street', x: 35, y: 21.5, width: 80, height: 9 },
        ];
        expect(withoutFooter(runs).map((r) => r.str)).toEqual(['Body']);
    });
    it('joins a line with a space only when the next word could not fit', () => {
        const lines = groupLines([
            { str: 'A long line that runs to the edge', x: 0, y: 100, width: 190, height: 12 },
            { str: 'wrapped tail.', x: 0, y: 84, width: 70, height: 12 },
            { str: 'New point.', x: 0, y: 68, width: 55, height: 12 },
        ]);
        expect(joinCellLines(lines, 200)).toBe('A long line that runs to the edge wrapped tail.\nNew point.');
    });
});
describe('gallery links', () => {
    const html = `
    <div class="x" id="attachment-501" data-url="https://cdn.example.net/a/one.jpg" data-caption="SCULLERY / Door"></div>
    <div data-url="https://cdn.example.net/a/two.jpg?w=1&amp;h=2" id="attachment-502"></div>
    <div id="something-else" data-url="https://cdn.example.net/a/three.jpg"></div>`;
    it('maps attachment ids to photo URLs, whatever the attribute order', () => {
        expect([...parseGalleryHtml(html)]).toEqual([
            ['501', 'https://cdn.example.net/a/one.jpg'],
            ['502', 'https://cdn.example.net/a/two.jpg?w=1&h=2'],
        ]);
        expect(attachmentId('https://my.inventorybase.com/t/1/gallery#attachment-502')).toBe('502');
    });
    it('swaps gallery anchors for direct URLs and leaves unknown ones alone', () => {
        const report = {
            format: 'inventorybase',
            kind: 'check_out',
            title: 't',
            checkInDate: null,
            checkOutDate: null,
            rooms: [{ ref: '1', name: 'SCULLERY', items: [], photos: [{ id: 'a', ref: '1', page: 2, url: 'https://x/gallery#attachment-501' }] }],
            unplaced: [{ id: 'b', ref: null, page: 3, url: 'https://x/gallery#attachment-999' }],
            warnings: [],
        };
        expect(applyGallery(report, parseGalleryHtml(html))).toBe(1);
        expect(report.rooms[0].photos[0].url).toBe('https://cdn.example.net/a/one.jpg');
        expect(report.unplaced[0].url).toBe('https://x/gallery#attachment-999');
    });
});
describe('PDF byte extraction', () => {
    const jpeg = latin1('\xff\xd8\xff\xe0fake-jpeg-body\xff\xd9');
    it('parses pdf.js object refs', () => {
        expect(parseObjectRef('84R')).toEqual({ num: 84, gen: 0 });
        expect(parseObjectRef('12R3')).toEqual({ num: 12, gen: 3 });
        expect(parseObjectRef('img_p0_1')).toBeNull();
    });
    it('copies a DCT stream verbatim, with a direct or an indirect length', async () => {
        const body = String.fromCharCode(...jpeg);
        const pdf = latin1(`%PDF-1.5\n7 0 obj\n${body.length}\nendobj\n` +
            `5 0 obj\n<< /Subtype /Image /Filter /DCTDecode /Length ${body.length} >>\nstream\n${body}\nendstream\nendobj\n` +
            `6 0 obj\n<< /Subtype /Image /Filter [/DCTDecode] /Length 7 0 R >>\nstream\r\n${body}\r\nendstream\nendobj\n` +
            `8 0 obj\n<< /Subtype /Image /Filter /FlateDecode /Length 3 >>\nstream\nabc\nendstream\nendobj\n`);
        const index = new PdfObjectIndex(pdf);
        expect(await jpegFor(index, '5R')).toEqual(jpeg);
        expect(await jpegFor(index, '6R')).toEqual(jpeg);
        expect(await jpegFor(index, '8R')).toBeNull();
        expect(await jpegFor(index, '99R')).toBeNull();
    });
    it('undoes an extra Flate layer around a JPEG', async () => {
        const packed = String.fromCharCode(...(await deflate(jpeg)));
        const pdf = latin1(`%PDF-1.5\n3 0 obj\n<< /Filter [/FlateDecode /DCTDecode] /Length ${packed.length} >>\nstream\n${packed}\nendstream\nendobj\n`);
        expect(await jpegFor(new PdfObjectIndex(pdf), '3R')).toEqual(jpeg);
    });
});
describe('PNG encoder', () => {
    it('writes a valid header and losslessly compressed RGB rows', async () => {
        const pixels = new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 9, 9, 9]);
        const png = await encodePng(2, 2, pixels, 2);
        expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
        const view = new DataView(png.buffer);
        expect(String.fromCharCode(...png.subarray(12, 16))).toBe('IHDR');
        expect([view.getUint32(16), view.getUint32(20), png[24], png[25]]).toEqual([2, 2, 8, 2]);
        const idatLength = view.getUint32(33);
        const raw = await inflate(png.subarray(41, 41 + idatLength));
        expect([...raw]).toEqual([0, 255, 0, 0, 0, 255, 0, 0, 0, 0, 255, 9, 9, 9]);
    });
});
