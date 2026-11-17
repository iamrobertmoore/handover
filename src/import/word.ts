// Word exports: each room is an ALL-CAPS heading over a table whose header names a check-in and a
// check-out column; the item name sits in the left column. There are no refs, so rooms and items are
// numbered in reading order. Photos follow under "PICTURES OF <ROOM> AT CHECK OUT/IN" headings.
// Word marks wrapped lines (pdf.js hasEOL), which tells a wrapped name or cell from a new row.

import { emptyReport, readCover } from './cover';
import { right, top, type DocumentModel, type PageImage, type PageModel, type TextRun } from './model';
import { toPhoto } from './photos';
import { groupLines, isAllCaps, visibleRuns, withoutFooter, type Line } from './text';
import type { ImportedReport, ReportPhoto, ReportRoom } from './types';

const HEADING_HEIGHT = 13;
const COLUMN_SLACK = 4;
const PHOTO_HEADING = /^(?:PICTURES|PHOTOS) OF (.+?)(?: AT (?:CHECK[\s-]?(?:IN|OUT)|INVENTORY))?\s*$/i;
const STOP_WORDS = new Set(['AND', 'THE', 'FOR', 'WITH']);
/** An image drawn on this many pages is page furniture (a logo), not a photo. */
const LOGO_PAGES = 3;

interface Columns {
  checkIn: number;
  checkOut: number;
}

interface Cell {
  lines: TextRun[][];
}

interface RowDraft {
  name: TextRun[];
  checkIn: Cell;
  checkOut: Cell;
}

interface RoomDraft {
  name: string;
  rows: RowDraft[];
  photos: { page: number; image: PageImage; index: number }[];
}

type Event = { kind: 'line'; y: number; line: Line } | { kind: 'image'; y: number; image: PageImage; index: number };

/** Lines joined as Word laid them out: a run flagged end-of-line wrapped, anything else was a break. */
export function joinWordLines(lines: TextRun[][]): string {
  let out = '';
  lines.forEach((runs, i) => {
    const text = runs.map((r) => r.str.trim()).join(' ');
    if (i > 0) out += lines[i - 1][lines[i - 1].length - 1].eol ? ' ' : '\n';
    out += text;
  });
  return out;
}

export function headerColumns(line: Line): Columns | null {
  const checkIn = line.runs.find((r) => /^(?:.{0,30}\bat )?check[\s-]?in$/i.test(r.str.trim()));
  const checkOut = line.runs.find((r) => /^(?:.{0,30}\bat )?check[\s-]?out$/i.test(r.str.trim()));
  return checkIn && checkOut && checkIn.x < checkOut.x ? { checkIn: checkIn.x, checkOut: checkOut.x } : null;
}

function wordsOverlap(a: string, b: string): number {
  const words = (s: string) => new Set(s.toUpperCase().split(/[^A-Z0-9]+/).filter((w) => w.length > 2 && !STOP_WORDS.has(w)));
  const wa = words(a);
  return [...words(b)].filter((w) => wa.has(w)).length;
}

function logoRefs(pages: PageModel[]): Set<string> {
  const pagesByRef = new Map<string, Set<number>>();
  for (const page of pages) {
    for (const image of page.images) {
      if (!image.objectRef) continue;
      const seen = pagesByRef.get(image.objectRef) ?? new Set<number>();
      seen.add(page.number);
      pagesByRef.set(image.objectRef, seen);
    }
  }
  return new Set([...pagesByRef].filter(([, p]) => p.size >= LOGO_PAGES).map(([ref]) => ref));
}

class Reader {
  rooms: RoomDraft[] = [];
  unplaced: ReportPhoto[] = [];
  skippedTables = 0;
  private columns: Columns | null = null;
  private row: RowDraft | null = null;
  private photoRoom: RoomDraft | null = null;
  /** Past the end of a photo section, in closing notes: images there belong to no room. */
  private outside = false;
  private keptLogos = new Set<string>();

  constructor(private readonly logos: Set<string>) {}

  read(page: PageModel): void {
    const runs = withoutFooter(visibleRuns(page.texts));
    const events: Event[] = page.images.map((image, index) => ({ kind: 'image', y: top(image), image, index }));
    for (const line of groupLines(runs)) events.push({ kind: 'line', y: line.y + 8, line });
    for (const event of events.sort((a, b) => b.y - a.y)) {
      if (event.kind === 'image') this.addImage(page.number, event.image, event.index);
      else this.addLine(event.line);
    }
  }

  private get room(): RoomDraft | undefined {
    return this.rooms[this.rooms.length - 1];
  }

  private addImage(page: number, image: PageImage, index: number): void {
    if (image.objectRef && this.logos.has(image.objectRef)) {
      if (this.keptLogos.has(image.objectRef)) return;
      this.keptLogos.add(image.objectRef);
      this.unplaced.push(toPhoto({ page, box: image, image }, null, index));
      return;
    }
    const target = this.outside ? undefined : (this.photoRoom ?? this.room);
    if (target) target.photos.push({ page, image, index });
    else this.unplaced.push(toPhoto({ page, box: image, image }, null, index));
  }

  private addLine(line: Line): void {
    const big = line.runs.some((r) => r.height >= HEADING_HEIGHT);
    if (big && isAllCaps(line.text)) {
      this.heading(line.text.trim());
      return;
    }
    if (this.photoRoom && isAllCaps(line.text) && line.text.trim().length >= 6) {
      // A smaller capitals heading after the photos (guidance notes, terms) closes the section.
      this.photoRoom = null;
      this.outside = true;
      return;
    }
    const header = headerColumns(line);
    if (header) {
      this.columns = header;
      this.row = null;
      return;
    }
    if (!this.columns || !this.room) return;
    if (!this.fits(line)) {
      this.columns = null;
      this.row = null;
      return;
    }
    this.addRow(line.runs, this.columns, this.room);
  }

  private heading(text: string): void {
    this.columns = null;
    this.row = null;
    const photos = text.match(PHOTO_HEADING);
    if (photos) {
      const best = [...this.rooms].reverse().reduce<{ room: RoomDraft | null; score: number }>(
        (acc, room) => {
          const score = wordsOverlap(room.name, photos[1]);
          return score > acc.score ? { room, score } : acc;
        },
        { room: null, score: 0 },
      );
      this.photoRoom = best.room ?? this.room ?? null;
      this.outside = false;
      return;
    }
    this.photoRoom = null;
    this.outside = false;
    this.rooms.push({ name: text, rows: [], photos: [] });
  }

  /** Table text stays inside its column; a run reaching over a column edge is prose, not table. */
  private fits(line: Line): boolean {
    const { checkIn, checkOut } = this.columns as Columns;
    return line.runs.every((r) => {
      const edge = r.x < checkIn - COLUMN_SLACK ? checkIn : r.x < checkOut - COLUMN_SLACK ? checkOut : Infinity;
      return right(r) <= edge + COLUMN_SLACK;
    });
  }

  private addRow(runs: TextRun[], columns: Columns, room: RoomDraft): void {
    const name = runs.filter((r) => r.x < columns.checkIn - COLUMN_SLACK);
    const checkIn = runs.filter((r) => r.x >= columns.checkIn - COLUMN_SLACK && r.x < columns.checkOut - COLUMN_SLACK);
    const checkOut = runs.filter((r) => r.x >= columns.checkOut - COLUMN_SLACK);
    if (name.length > 0) {
      const previous = this.row?.name[this.row.name.length - 1];
      if (this.row && previous?.eol) this.row.name.push(...name);
      else {
        this.row = { name, checkIn: { lines: [] }, checkOut: { lines: [] } };
        room.rows.push(this.row);
      }
    }
    if (!this.row) return;
    if (checkIn.length > 0) this.row.checkIn.lines.push(checkIn);
    if (checkOut.length > 0) this.row.checkOut.lines.push(checkOut);
  }
}

export function parseWord(doc: DocumentModel): ImportedReport {
  const report = emptyReport('word', readCover(doc));
  const reader = new Reader(logoRefs(doc.pages));
  for (const page of doc.pages) reader.read(page);
  let n = 0;
  const skipped: string[] = [];
  for (const draft of reader.rooms) {
    const rows = draft.rows.filter((r) => r.checkIn.lines.length + r.checkOut.lines.length > 0);
    const photos = draft.photos;
    if (rows.length === 0) {
      skipped.push(draft.name);
      report.unplaced.push(...photos.map((p) => toPhoto({ page: p.page, box: p.image, image: p.image }, null, p.index)));
      continue;
    }
    n += 1;
    const room: ReportRoom = {
      ref: String(n),
      name: draft.name,
      items: rows.map((r, i) => ({
        ref: `${n}.${i + 1}`,
        name: r.name.map((t) => t.str.trim()).join(' '),
        atCheckIn: joinWordLines(r.checkIn.lines),
        atCheckOut: joinWordLines(r.checkOut.lines),
      })),
      photos: photos.map((p) => toPhoto({ page: p.page, box: p.image, image: p.image }, String(n), p.index)),
    };
    report.rooms.push(room);
  }
  report.unplaced.unshift(...reader.unplaced);
  report.warnings.push('Word exports carry no item refs: rooms and items are numbered in the order they appear, and photos are tied to rooms, not items.');
  if (report.rooms.length === 0) report.warnings.push('No tables with check-in and check-out columns were found.');
  if (skipped.length > 0) report.warnings.push(`Sections without a check-in and check-out table were not read: ${skipped.join(', ')}.`);
  return report;
}
