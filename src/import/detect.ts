// Tells the report formats apart from the page model alone. Each format collects points from the
// fingerprints it leaves; the best score wins if it clears a minimum, otherwise the format is unknown.

import type { DocumentModel } from './model';
import { groupLines, visibleRuns } from './text';
import type { ImportedReport } from './types';

export type ReportFormat = ImportedReport['format'];

export interface Detection {
  format: ReportFormat;
  scores: Record<Exclude<ReportFormat, 'unknown' | 'photo'>, number>;
  warnings: string[];
}

const MIN_SCORE = 3;

export function detectFormat(doc: DocumentModel): Detection {
  const runs = doc.pages.flatMap((p) => visibleRuns(p.texts).map((r) => r.str.trim()));
  const lines = doc.pages.flatMap((p) => groupLines(p.texts).map((l) => l.text));
  const urls = doc.pages.flatMap((p) => p.links.map((l) => l.url));
  const meta = `${doc.info.title ?? ''} ${doc.info.producer ?? ''} ${doc.info.creator ?? ''}`;
  const count = (items: string[], pattern: RegExp) => items.filter((s) => pattern.test(s)).length;

  const scores = { inventorybase: 0, isurvey: 0, word: 0 };

  if (urls.some((u) => /inventorybase\.com/i.test(u))) scores.inventorybase += 3;
  if (count(runs, /^Ref\s*#\s*\d+(\.\d+)*$/i) >= 2) scores.inventorybase += 2;
  if (count(lines, /^Ref\b.*\bat Check In\b.*\bat Check Out\b/i) >= 1) scores.inventorybase += 2;

  if (/isurvey/i.test(meta)) scores.isurvey += 3;
  if (count(lines, /^Element\s+Element Description\s+Observations/i) >= 1) scores.isurvey += 2;
  if (count(runs, /^Tenant Initials\b/i) >= 2) scores.isurvey += 1;
  if (count(runs, /^\d+:\s+\S/) >= 2) scores.isurvey += 1;

  if (/microsoft.*word/i.test(meta)) scores.word += 3;
  if (count(lines, /^Room\s*\/\s*item\b/i) >= 1) scores.word += 1;
  if (count(lines, /^PICTURES OF\b/) >= 1) scores.word += 1;

  const ranked = (Object.entries(scores) as [Exclude<ReportFormat, 'unknown' | 'photo'>, number][]).sort((a, b) => b[1] - a[1]);
  const [best, bestScore] = ranked[0];
  if (bestScore < MIN_SCORE) {
    return {
      format: 'unknown',
      scores,
      warnings: ['This report layout is not one Handover recognises yet (InventoryBase, iSurvey or Word export). Photos were kept; rooms and items were not read.'],
    };
  }
  return { format: best, scores, warnings: [] };
}
