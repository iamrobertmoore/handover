// Browser entry: reads a clerk's PDF on the user's device and returns the imported report.
// pdf.js runs in its own worker, bundled by Vite; nothing is uploaded anywhere.

import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { applyGallery, parseGalleryHtml } from './gallery';
import { importDocument } from './importer';
import { readPdf, type ReadOptions } from './pdfjs';
import type { ImportedReport } from './types';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export async function importPdf(file: Blob | Uint8Array, options: ReadOptions = {}): Promise<ImportedReport> {
  const data = file instanceof Uint8Array ? file : new Uint8Array(await file.arrayBuffer());
  return importDocument(await readPdf(pdfjs, data, options));
}

/** Optional: a saved InventoryBase gallery page turns gallery links into direct photo URLs. */
export function linkGallery(report: ImportedReport, galleryHtml: string): number {
  return applyGallery(report, parseGalleryHtml(galleryHtml));
}
