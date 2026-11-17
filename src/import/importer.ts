// Entry point for parsing: page model in, ImportedReport out. Pure, so it runs the same in the
// browser, in tests and in Node scripts.

import { emptyReport, readCover } from './cover';
import { detectFormat } from './detect';
import { parseInventoryBase } from './inventorybase';
import { parseISurvey } from './isurvey';
import { parseWord } from './word';
import type { DocumentModel } from './model';
import { allImagesUnplaced } from './photos';
import type { ImportedReport } from './types';

type Parser = (doc: DocumentModel) => ImportedReport;

const PARSERS: Partial<Record<ImportedReport['format'], Parser>> = {
  inventorybase: parseInventoryBase,
  isurvey: parseISurvey,
  word: parseWord,
};

/** For formats without a parser: keep every photo so nothing the clerk captured is lost. */
export function photosOnly(doc: DocumentModel, format: ImportedReport['format'], warnings: string[]): ImportedReport {
  const report = emptyReport(format, readCover(doc));
  report.unplaced = allImagesUnplaced(doc.pages);
  report.warnings.push(...warnings);
  return report;
}

export function importDocument(doc: DocumentModel): ImportedReport {
  const detection = detectFormat(doc);
  const parser = PARSERS[detection.format];
  if (!parser) {
    const warnings =
      detection.format === 'unknown'
        ? detection.warnings
        : [`This looks like a ${detection.format} report, which Handover cannot read room by room yet. Photos were kept; rooms and items were not read.`];
    return photosOnly(doc, detection.format, warnings);
  }
  const report = parser(doc);
  report.warnings.unshift(...detection.warnings);
  return report;
}
