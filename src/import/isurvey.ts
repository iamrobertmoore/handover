// iSurvey reports (portrait): each room opens with a "3: Kitchen" heading and a grid of uncaptioned
// room photos, then lists items as "3.1 Door" with a description on the left and the condition on
// the right. Defects follow in an "Element | Element Description | Observations" table with refs
// such as "3.1.1", and their photos are captioned with that ref and the observation text.

import { emptyReport, readCover } from './cover';
import { right, top, type DocumentModel, type PageImage, type PageModel, type TextRun } from './model';
import { roomRefOf, toPhoto } from './photos';
import { groupLines, joinCellLines, visibleRuns, withoutFooter, wrapLimitFrom, type Line } from './text';
import type { ImportedReport, ReportItem, ReportPhoto, ReportRoom } from './types';

const ROOM_HEADING = /^(\d+):\s*(.+)$/;
const ITEM_HEADING = /^(\d+\.\d+)\s+(.+)$/;
const OBSERVATION_REF = /^\d+\.\d+\.\d+$/;
/** Captions start with an item or observation ref; "1: Gas" style captions belong to meters and keys. */
const CAPTION_REF = /^(\d+\.\d+(?:\.\d+)*)\b/;
const HEADING_HEIGHT = 13;
/** Item text starts at the left margin; the condition column starts well to the right. */
const CONDITION_X = 120;
const PAGE_MARGIN = 17;

interface Caption {
  runs: Set<TextRun>;
  ref: string | null;
}

type Event = { kind: 'line'; y: number; line: Line } | { kind: 'image'; y: number; image: PageImage; ref: string | null };

interface ItemDraft {
  ref: string;
  name: string[];
  description: Line[];
  text: Line[];
  limit: number;
}

/** The caption under an image: lines inside its width, starting just below it, closely spaced. */
export function captionUnder(image: PageImage, runs: TextRun[]): Caption {
  const candidates = runs.filter((r) => r.x >= image.x - 2 && r.x < right(image) && top(r) <= image.y + 2);
  const lines = groupLines(candidates);
  const block: Line[] = [];
  let lastY = image.y;
  for (const line of lines) {
    const gap = lastY - line.y;
    if (gap > (block.length === 0 ? 20 : 15)) break;
    block.push(line);
    lastY = line.y;
  }
  const first = block[0]?.text ?? '';
  return { runs: new Set(block.flatMap((l) => l.runs)), ref: first.match(CAPTION_REF)?.[1] ?? null };
}

function pageEvents(page: PageModel): Event[] {
  const runs = withoutFooter(visibleRuns(page.texts)).filter((r) => r.y < page.height - 35);
  const captioned = new Set<TextRun>();
  const events: Event[] = page.images.map((image) => {
    const caption = captionUnder(image, runs);
    caption.runs.forEach((r) => captioned.add(r));
    return { kind: 'image', y: top(image), image, ref: caption.ref };
  });
  for (const line of groupLines(runs.filter((r) => !captioned.has(r)))) events.push({ kind: 'line', y: line.y + 10, line });
  return events.sort((a, b) => b.y - a.y);
}

class Reader {
  rooms: ReportRoom[] = [];
  photos: ReportPhoto[] = [];
  afterRooms: ReportPhoto[] = [];
  private drafts = new Map<ReportRoom, ItemDraft[]>();
  private item: ItemDraft | null = null;
  private observationColumns: number[] | null = null;
  private finished = false;
  private seen = new Set<string>();

  constructor(private readonly kind: ImportedReport['kind']) {}

  read(page: PageModel): void {
    pageEvents(page).forEach((event, i) => {
      if (event.kind === 'image') this.addPhoto(page.number, event.image, event.ref, i);
      else this.addLine(event.line, page.width - PAGE_MARGIN);
    });
  }

  private get room(): ReportRoom | undefined {
    return this.finished ? undefined : this.rooms[this.rooms.length - 1];
  }

  private addPhoto(page: number, image: PageImage, captionRef: string | null, index: number): void {
    // The closing summary repeats photos already shown in the rooms; the PDF reuses the same object.
    if (image.objectRef) {
      if (this.seen.has(image.objectRef)) return;
      this.seen.add(image.objectRef);
    }
    const ref = captionRef ?? this.room?.ref ?? null;
    const photo = toPhoto({ page, box: image, image }, ref, index);
    // Photos in the closing summary repeat the rooms' photos; they are kept, but not placed twice.
    if (this.finished) this.afterRooms.push(photo);
    else this.photos.push(photo);
  }

  private addLine(line: Line, limit: number): void {
    if (this.finished) return;
    const big = line.runs.some((r) => r.height >= HEADING_HEIGHT);
    const roomHeading = big ? line.text.match(ROOM_HEADING) : null;
    if (roomHeading) {
      const room: ReportRoom = { ref: roomHeading[1], name: roomHeading[2].trim(), items: [], photos: [] };
      this.rooms.push(room);
      this.drafts.set(room, []);
      this.item = null;
      this.observationColumns = null;
      return;
    }
    const room = this.room;
    if (!room) return;
    // A big heading that is not a numbered room (the observations summary, declarations) ends the rooms.
    if (big) {
      this.finished = true;
      return;
    }
    const itemHeading = line.x < CONDITION_X ? line.runs[0].str.trim().match(ITEM_HEADING) : null;
    if (itemHeading && roomRefOf(itemHeading[1]) === room.ref) {
      this.startItem(room, itemHeading[1], [itemHeading[2]], limit);
      this.addRuns(line.runs.slice(1), limit);
      this.observationColumns = null;
      return;
    }
    if (/^Element\b.*\bObservations\b/i.test(line.text)) {
      this.observationColumns = line.runs.map((r) => r.x);
      return;
    }
    if (this.observationColumns) this.addObservation(room, line, limit);
    else this.addRuns(line.runs, limit);
  }

  private startItem(room: ReportRoom, ref: string, name: string[], limit: number): void {
    this.item = { ref, name, description: [], text: [], limit };
    this.drafts.get(room)?.push(this.item);
  }

  private addRuns(runs: TextRun[], limit: number): void {
    if (!this.item || runs.length === 0) return;
    const description = runs.filter((r) => r.x < CONDITION_X);
    const condition = runs.filter((r) => r.x >= CONDITION_X);
    if (description.length > 0) this.item.description.push(...groupLines(description));
    if (condition.length > 0) this.item.text.push(...groupLines(condition));
    this.item.limit = limit;
  }

  /** Observation rows: a ref left of the "Element" column, then element, description and observation. */
  private addObservation(room: ReportRoom, line: Line, limit: number): void {
    const columns = this.observationColumns ?? [];
    const column = (r: TextRun) => columns.reduce((found, x, i) => (x <= r.x + 4 ? i : found), -1);
    const ref = line.runs.find((r) => column(r) === -1 && OBSERVATION_REF.test(r.str.trim()));
    if (ref) this.startItem(room, ref.str.trim(), [], limit);
    if (!this.item) return;
    for (const r of line.runs) {
      const c = column(r);
      if (c === 0) this.item.name.push(r.str.trim());
      else if (c === 1) this.item.description.push(...groupLines([r]));
      else if (c >= 2) this.item.text.push(...groupLines([r]));
    }
  }

  finish(): ReportRoom[] {
    const longest = Math.max(0, ...[...this.drafts.values()].flat().flatMap((d) => d.text.map((l) => l.right)));
    for (const room of this.rooms) {
      room.items = (this.drafts.get(room) ?? []).map((d) => this.toItem(d, wrapLimitFrom(d.limit, longest)));
    }
    return this.rooms;
  }

  private toItem(d: ItemDraft, limit: number): ReportItem {
    const description = d.description.map((l) => l.text).join(' ');
    const base = d.name.join(' ');
    const name = description ? `${base}: ${description}` : base;
    const text = joinCellLines(d.text, limit);
    const isCheckIn = this.kind === 'check_in' || this.kind === 'inventory';
    return { ref: d.ref, name, atCheckIn: isCheckIn ? text : '', atCheckOut: isCheckIn ? '' : text };
  }
}

export function parseISurvey(doc: DocumentModel): ImportedReport {
  const report = emptyReport('isurvey', readCover(doc));
  const reader = new Reader(report.kind);
  for (const page of doc.pages) reader.read(page);
  report.rooms = reader.finish();
  const byRef = new Map(report.rooms.map((r) => [r.ref, r]));
  for (const photo of reader.photos) {
    const room = photo.ref === null ? undefined : byRef.get(roomRefOf(photo.ref));
    if (room) room.photos.push(photo);
    else report.unplaced.push(photo);
  }
  report.unplaced.push(...reader.afterRooms);
  if (report.rooms.length === 0) report.warnings.push('No numbered rooms ("1: Hallway") found in this iSurvey report.');
  if (report.unplaced.length > 0) {
    report.warnings.push(`${report.unplaced.length} photo(s) sit outside the numbered rooms (meters, keys, alarms, closing summary); kept as unplaced.`);
  }
  report.warnings.push('iSurvey reports have one condition column; it is read as the ' + (report.kind === 'check_in' || report.kind === 'inventory' ? 'check-in' : 'check-out') + ' text.');
  return report;
}
