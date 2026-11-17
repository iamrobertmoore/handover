// InventoryBase reports: one table per room under an ALL-CAPS heading, with a header row that starts
// "Ref" and names the check-in and check-out columns. Item rows start with a ref such as "10.3" in the
// first column; cells wrap over several lines and can run on to the next page. Photos follow each
// room, captioned "Ref #10.3" (an item) or "Ref #10" (the room), each linking to the online gallery.

import { readCover, emptyReport } from './cover';
import { containsPoint, right, textMidY, type DocumentModel, type PageModel, type TextRun } from './model';
import { isWebLink, photoSlots, placePhotos, toPhoto } from './photos';
import { groupLines, isAllCaps, joinCellLines, visibleRuns, withoutFooter, wrapLimitFrom, type Line } from './text';
import type { ImportedReport, ReportItem, ReportPhoto, ReportRoom } from './types';

const CAPTION = /^Ref\s*#\s*(\d+(?:\.\d+)*)\s*$/i;
const ITEM_REF = /^\d+(?:\.\d+)+$/;
/** Header text and cell text in the same column start within a few points of each other. */
const COLUMN_SLACK = 4;
const CELL_PADDING = 4;
/** Room headings are set at 14pt and table text at 11 to 12pt. */
const HEADING_HEIGHT = 13;

type Role = 'ref' | 'name' | 'checkIn' | 'checkOut' | 'extra';

interface Column {
  x: number;
  role: Role;
  /** Where a line in this column must wrap. */
  limit: number;
}

interface CellPart {
  lines: Line[];
  /** Start of the column the text sat in, and the furthest a line there could reach. */
  x: number;
  limit: number;
}

interface ItemDraft {
  ref: string;
  cells: Map<number, CellPart[]>;
  columns: Column[];
}

interface RoomDraft {
  name: string;
  items: ItemDraft[];
}

export function captionRef(text: string): string | null {
  return text.match(CAPTION)?.[1] ?? null;
}

function roleOf(header: string, index: number): Role {
  if (index === 0) return 'ref';
  if (/check[\s-]?out/i.test(header)) return 'checkOut';
  if (/check[\s-]?in/i.test(header)) return 'checkIn';
  return index === 1 ? 'name' : 'extra';
}

export function isHeaderLine(line: Line): boolean {
  return line.runs.length >= 3 && line.runs[0].str.trim() === 'Ref';
}

export function columnsFromHeader(line: Line, pageWidth: number): Column[] {
  const starts = line.runs.map((r) => r.x);
  // The table is centred on the page, so its right edge mirrors the left margin.
  const tableRight = pageWidth - starts[0] + COLUMN_SLACK;
  return line.runs.map((r, i) => ({
    x: r.x,
    role: roleOf(r.str, i),
    limit: (i + 1 < starts.length ? starts[i + 1] : tableRight) - CELL_PADDING,
  }));
}

function columnIndex(columns: Column[], x: number): number {
  let index = 0;
  columns.forEach((c, i) => {
    if (c.x <= x + COLUMN_SLACK) index = i;
  });
  return index;
}

/** Lines directly above a header row that are all capitals form the room heading. */
function headingAbove(lines: Line[], headerIndex: number, floor: number): number {
  let start = headerIndex;
  while (start - 1 >= floor && headerIndex - start < 4 && isAllCaps(lines[start - 1].text)) {
    const gap = lines[start - 1].y - lines[start].y;
    if (gap > 40) break;
    start -= 1;
  }
  return start;
}

/** Captions and anything drawn over a photo are not table text. */
function tableRuns(page: PageModel): TextRun[] {
  const boxes = [...page.images, ...page.links.filter((l) => isWebLink(l.url))];
  return withoutFooter(visibleRuns(page.texts)).filter(
    (r) => !CAPTION.test(r.str.trim()) && !boxes.some((b) => containsPoint(b, r.x + r.width / 2, textMidY(r))),
  );
}

class TableReader {
  rooms: RoomDraft[] = [];
  private columns: Column[] | null = null;
  private item: ItemDraft | null = null;

  readPage(page: PageModel): void {
    const lines = groupLines(tableRuns(page));
    const headers = lines.map((l, i) => (isHeaderLine(l) ? i : -1)).filter((i) => i >= 0);
    let from = 0;
    for (const h of headers) {
      const headingStart = headingAbove(lines, h, from);
      this.readRows(lines.slice(from, headingStart));
      const heading = lines.slice(headingStart, h).map((l) => l.text).join(' ');
      this.startTable(heading, columnsFromHeader(lines[h], page.width));
      from = h + 1;
    }
    this.readRows(lines.slice(from));
  }

  private startTable(heading: string, columns: Column[]): void {
    this.columns = columns;
    const current = this.rooms[this.rooms.length - 1];
    // A repeated header with no heading (or the same heading) continues the room on a new page.
    if (current && (heading === '' || heading === current.name)) return;
    this.rooms.push({ name: heading || 'Untitled section', items: [] });
    this.item = null;
  }

  private readRows(lines: Line[]): void {
    const columns = this.columns;
    const room = this.rooms[this.rooms.length - 1];
    if (!columns || !room) return;
    const end = lines.findIndex((l) => !fitsTable(l, columns));
    if (end >= 0) {
      // Prose after the last table (terms, declarations) must not run on into the last item.
      this.readRows(lines.slice(0, end));
      this.columns = null;
      this.item = null;
      return;
    }
    const runs = lines.flatMap((l) => l.runs);
    const refs = runs
      .filter((r) => columnIndex(columns, r.x) === 0 && ITEM_REF.test(r.str.trim()))
      .sort((a, b) => b.y - a.y);
    const owner = new Map<TextRun, ItemDraft | null>();
    const drafts = refs.map((r) => ({ ref: r.str.trim(), cells: new Map<number, CellPart[]>(), columns }));
    for (const run of runs) {
      if (refs.includes(run)) continue;
      // A run belongs to the closest ref at or above it; cell text sits a little below its ref's baseline.
      let index = -1;
      refs.forEach((ref, i) => {
        if (ref.y >= run.y - 3) index = i;
      });
      owner.set(run, index >= 0 ? drafts[index] : this.item);
    }
    for (const draft of drafts) room.items.push(draft);
    const byItem = new Map<ItemDraft, TextRun[]>();
    for (const [run, item] of owner) {
      if (!item) continue;
      byItem.set(item, [...(byItem.get(item) ?? []), run]);
    }
    for (const [item, itemRuns] of byItem) addRuns(item, itemRuns, columns);
    if (drafts.length > 0) this.item = drafts[drafts.length - 1];
  }
}

/** Table text stays inside its column and is body sized; a run spanning columns or a big heading is not. */
export function fitsTable(line: Line, columns: Column[]): boolean {
  if (isAllCaps(line.text) && Math.max(...line.runs.map((r) => r.height)) >= HEADING_HEIGHT) return false;
  return line.runs.every((r) => {
    const next = columns[columnIndex(columns, r.x) + 1];
    return !next || right(r) <= next.x + COLUMN_SLACK;
  });
}

function addRuns(item: ItemDraft, runs: TextRun[], columns: Column[]): void {
  const perColumn = new Map<number, TextRun[]>();
  for (const run of runs) {
    const col = columnIndex(columns, run.x);
    if (col === 0) continue;
    perColumn.set(col, [...(perColumn.get(col) ?? []), run]);
  }
  for (const [col, colRuns] of perColumn) {
    const parts = item.cells.get(col) ?? [];
    parts.push({ lines: groupLines(colRuns), x: columns[col].x, limit: columns[col].limit });
    item.cells.set(col, parts);
  }
}

/** The longest line seen in each column (keyed by its start) anywhere in the report. */
type WrapLimits = Map<number, number>;

function wrapLimits(drafts: RoomDraft[]): WrapLimits {
  const limits: WrapLimits = new Map();
  for (const part of drafts.flatMap((d) => d.items.flatMap((i) => [...i.cells.values()].flat()))) {
    const key = Math.round(part.x);
    const longest = Math.max(...part.lines.map((l) => l.right));
    limits.set(key, Math.max(limits.get(key) ?? 0, longest));
  }
  return limits;
}

function wrapLimit(part: CellPart, limits: WrapLimits): number {
  return wrapLimitFrom(part.limit, limits.get(Math.round(part.x)));
}

function cellText(parts: CellPart[] | undefined, limits: WrapLimits): string {
  if (!parts) return '';
  return parts
    .map((p) => joinCellLines(p.lines, wrapLimit(p, limits)))
    .filter((t) => t !== '')
    .join('\n');
}

function nameText(parts: CellPart[] | undefined): string {
  return (parts ?? []).flatMap((p) => p.lines.map((l) => l.text)).join(' ');
}

export function finishItem(draft: ItemDraft, limits: WrapLimits = new Map()): ReportItem {
  const indexOf = (role: Role) => draft.columns.findIndex((c) => c.role === role);
  const extras = draft.columns
    .map((c, i) => (c.role === 'extra' ? cellText(draft.cells.get(i), limits).replace(/\n/g, ' ') : ''))
    .filter((t) => t !== '');
  let name = nameText(draft.cells.get(indexOf('name')));
  for (const extra of extras) name = name === '' ? extra : `${name}${name.endsWith(':') ? '' : ':'} ${extra}`;
  return {
    ref: draft.ref,
    name,
    atCheckIn: cellText(draft.cells.get(indexOf('checkIn')), limits),
    atCheckOut: cellText(draft.cells.get(indexOf('checkOut')), limits),
  };
}

function finishRooms(drafts: RoomDraft[]): ReportRoom[] {
  let lastRef = 0;
  const limits = wrapLimits(drafts);
  return drafts.map((d) => {
    const items = d.items.map((i) => finishItem(i, limits));
    const first = items[0]?.ref.split('.')[0];
    const ref = first ?? String(lastRef + 1);
    lastRef = Number(ref) || lastRef + 1;
    return { ref, name: d.name, items, photos: [] };
  });
}

function readPhotos(pages: PageModel[], warnings: string[]): ReportPhoto[] {
  const photos: ReportPhoto[] = [];
  let uncaptioned = 0;
  let orphanCaptions = 0;
  for (const page of pages) {
    const captions = visibleRuns(page.texts).filter((t) => CAPTION.test(t.str.trim()));
    const slots = photoSlots(page, captions);
    slots.forEach((slot, i) => {
      const ref = slot.caption ? captionRef(slot.caption.str.trim()) : null;
      if (ref === null) uncaptioned += 1;
      photos.push(toPhoto(slot, ref, i));
    });
    orphanCaptions += captions.filter((c) => !slots.some((s) => s.caption === c)).length;
  }
  if (uncaptioned > 0) warnings.push(`${uncaptioned} image(s) had no "Ref #" caption (logos or cover photos); kept as unplaced.`);
  if (orphanCaptions > 0) warnings.push(`${orphanCaptions} "Ref #" caption(s) had no photo or link next to them.`);
  return photos;
}

export function parseInventoryBase(doc: DocumentModel): ImportedReport {
  const report = emptyReport('inventorybase', readCover(doc));
  const reader = new TableReader();
  for (const page of doc.pages) reader.readPage(page);
  report.rooms = finishRooms(reader.rooms);
  if (report.rooms.length === 0) report.warnings.push('No room tables found: is this really an InventoryBase report?');
  placePhotos(readPhotos(doc.pages, report.warnings), report.rooms, report.unplaced);
  const stray = report.unplaced.filter((p) => p.ref !== null).length;
  if (stray > 0) report.warnings.push(`${stray} captioned photo(s) name a room that is not in the report; kept as unplaced.`);
  return report;
}
