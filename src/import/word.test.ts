import type { TextRun } from './model';
import { doc, newPage, widthOf, type PageBuilder } from './synthetic';
import { joinWordLines, parseWord } from './word';

const NAME = 60;
const IN = 305;
const OUT = 549;
const LOGO = { objectRef: '7R' };

/** Word marks a line that wraps inside its paragraph; `wraps` sets that flag. */
function run(b: PageBuilder, str: string, x: number, y: number, wraps = false, height = 12): PageBuilder {
  b.page.texts.push({ str, x, y, width: widthOf(str, height), height, eol: wraps });
  return b;
}

function page(n: number) {
  return newPage(n).image(54, 520, 68, 40, LOGO).row(37, [[55, 'Example Inventories'], [756, `Page ${n}`]], 9);
}

function report() {
  const cover = page(1).text('A Check out Report of:', 330, 450, 14).text('1 Example Street', 330, 420, 12).text('Check in completed on: 03/04/2029', 330, 300).text('Checkout completed. On: 01/02/2030', 330, 280);
  const table = page(2).text('SCULLERY', 330, 449, 14).row(421, [[NAME, 'Room/item'], [IN, 'Condition at check in'], [OUT, 'Condition at check out']], 11);
  run(table, 'Pantry door', NAME, 407, false, 11);
  run(table, 'Two hooks, one loose and', IN, 406.6, true);
  run(table, 'rattling.', IN, 392);
  run(table, 'Tidy.', IN, 377);
  run(table, 'As per check in', OUT, 406.6);
  run(table, 'Larder shelving and', NAME, 360, true, 11);
  run(table, 'brackets', NAME, 346, false, 11);
  run(table, 'Sound.', IN, 359.6);
  run(table, 'Dusty.', OUT, 359.6);
  const photos = page(3).text('PICTURES OF SCULLERY AT CHECK OUT', 300, 480, 14).image(65, 300, 171, 171, { objectRef: '20R' }).image(246, 300, 171, 171, { objectRef: '21R' });
  const notes = page(4).text('TENANT GUIDANCE NOTES', 300, 480, 12).image(60, 100, 120, 90, { objectRef: '22R' });
  return doc([cover, table, photos, notes], { producer: 'Microsoft Word for Microsoft 365' });
}

describe('Word export parser', () => {
  it('numbers rooms and items in order, since the export has no refs', () => {
    const parsed = parseWord(report());
    expect(parsed.kind).toBe('check_out');
    expect([parsed.checkInDate, parsed.checkOutDate]).toEqual(['2029-04-03', '2030-02-01']);
    expect(parsed.rooms.map((r) => [r.ref, r.name])).toEqual([['1', 'SCULLERY']]);
    expect(parsed.rooms[0].items.map((i) => i.ref)).toEqual(['1.1', '1.2']);
    expect(parsed.warnings.join(' ')).toMatch(/no item refs/);
  });

  it('uses Word line-wrap flags to merge wrapped names and cells, keeping paragraph breaks', () => {
    const [door, shelving] = parseWord(report()).rooms[0].items;
    expect(door).toEqual({ ref: '1.1', name: 'Pantry door', atCheckIn: 'Two hooks, one loose and rattling.\nTidy.', atCheckOut: 'As per check in' });
    expect(shelving).toEqual({ ref: '1.2', name: 'Larder shelving and brackets', atCheckIn: 'Sound.', atCheckOut: 'Dusty.' });
  });

  it('puts photos under a "PICTURES OF" heading on the matching room, and keeps one copy of the logo', () => {
    const parsed = parseWord(report());
    expect(parsed.rooms[0].photos.map((p) => [p.page, p.ref])).toEqual([
      [3, '1'],
      [3, '1'],
    ]);
    expect(parsed.unplaced.map((p) => p.page)).toEqual([1, 4]);
  });

  it('joins lines by the end-of-line flag alone', () => {
    const line = (str: string, eol: boolean): TextRun[] => [{ str, x: 0, y: 0, width: 10, height: 12, eol }];
    expect(joinWordLines([line('a', true), line('b', false), line('c', false)])).toBe('a b\nc');
  });
});
