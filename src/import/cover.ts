// Reading the report kind, title and dates from the opening pages. Shared by every format.

import type { DocumentModel } from './model';
import { findUkDate, groupLines, withoutFooter } from './text';
import type { ImportedReport, ReportKind } from './types';

export interface CoverFacts {
  kind: ReportKind;
  title: string;
  checkInDate: string | null;
  checkOutDate: string | null;
}

const KIND_PATTERNS: [ReportKind, RegExp][] = [
  ['check_out', /check[\s-]?out/i],
  ['check_in', /check[\s-]?in/i],
  ['mid_term', /mid[\s-]?term|interim|periodic|inspection/i],
  ['inventory', /inventory/i],
];

/** A kind named in a short heading-like line ("Check Out:", "Check-Out Report"), not in a sentence. */
export function kindFromHeading(text: string): ReportKind | null {
  const t = text.trim();
  if (t.length > 40 || /completed|date|on behalf|\d/i.test(t)) return null;
  for (const [kind, pattern] of KIND_PATTERNS) if (pattern.test(t)) return kind;
  return null;
}

export function readCover(doc: DocumentModel, pageCount = 2): CoverFacts {
  const lines = doc.pages.slice(0, pageCount).flatMap((p) => groupLines(withoutFooter(p.texts)).map((l) => l.text));
  let kind: ReportKind | null = null;
  let checkInDate: string | null = null;
  let checkOutDate: string | null = null;
  let heading = '';
  let subject = '';
  let firstDate: string | null = null;
  let labelledDate: string | null = null;
  lines.forEach((text, i) => {
    if (kind && !subject && !/^(for|of)$/i.test(text.trim())) subject = text.trim();
    if (!kind) {
      kind = kindFromHeading(text);
      if (kind) heading = text.replace(/[:\s]+$/, '');
    }
    const date = findUkDate(text);
    if (!date) return;
    firstDate ??= date;
    // "Date of Report" may sit on the line above its value.
    if (/\bdate\b/i.test(text) || /\bdate\b/i.test(lines[i - 1] ?? '')) labelledDate ??= date;
    if (!checkOutDate && /check[\s-]?out/i.test(text)) checkOutDate = date;
    else if (!checkInDate && /check[\s-]?in/i.test(text)) checkInDate = date;
  });
  const resolvedKind: ReportKind = kind ?? (checkOutDate ? 'check_out' : checkInDate ? 'check_in' : 'inventory');
  // A single "Date of Report" belongs to whichever visit the report records.
  if (resolvedKind === 'check_out') checkOutDate ??= labelledDate ?? firstDate;
  if (resolvedKind === 'check_in') checkInDate ??= labelledDate ?? firstDate;
  const metaTitle = doc.info.title?.trim() ?? '';
  const fromCover = heading && subject ? `${heading}: ${subject}` : heading;
  const title = (metaTitle && !/pdf report|untitled/i.test(metaTitle) ? metaTitle : fromCover) || 'Imported report';
  return { kind: resolvedKind, title, checkInDate, checkOutDate };
}

export function emptyReport(format: ImportedReport['format'], cover: CoverFacts): ImportedReport {
  return { format, ...cover, rooms: [], unplaced: [], warnings: [] };
}
