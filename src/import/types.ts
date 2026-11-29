// What any clerk report becomes once imported. The importers own the parsing; everything downstream
// (on-device reading, the diff, the ledger) only sees this shape.

export type ReportKind = 'check_in' | 'check_out' | 'inventory' | 'mid_term';

export interface ReportPhoto {
  id: string;
  /** Item ref the clerk captioned it with ("10.11"), or the room ref ("10") for room-level photos. */
  ref: string | null;
  /** Image bytes when embedded in the file. */
  bytes?: Uint8Array;
  mimeType?: 'image/jpeg' | 'image/png';
  /** Where the full-size original lives, when the report links out to it. */
  url?: string;
  page: number;
}

export interface ReportItem {
  ref: string;
  name: string;
  /** The clerk's text, verbatim, for each column the report has. */
  atCheckIn: string;
  atCheckOut: string;
  /** Set when Gemini Nano read this item from a photo or scan of the page (src/import/photo-report.ts). */
  readFrom?: { page: number };
}

export interface ReportRoom {
  ref: string;
  name: string;
  items: ReportItem[];
  photos: ReportPhoto[];
}

export interface ImportedReport {
  format: 'inventorybase' | 'isurvey' | 'word' | 'photo' | 'unknown';
  kind: ReportKind;
  title: string;
  /** ISO dates where the report states them. */
  checkInDate: string | null;
  checkOutDate: string | null;
  rooms: ReportRoom[];
  /** Photos that could not be tied to a room. Kept, never dropped silently. */
  unplaced: ReportPhoto[];
  warnings: string[];
}
