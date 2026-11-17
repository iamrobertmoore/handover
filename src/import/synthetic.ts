// Builders for small, hand-made page models used by the importer tests. Text widths are estimated
// from the string length, which is close enough for layout rules that only compare positions.

import type { DocumentInfo, DocumentModel, PageImage, PageModel } from './model';

export interface PageBuilder {
  page: PageModel;
  text(str: string, x: number, y: number, height?: number): PageBuilder;
  /** Several runs on one baseline, as [x, text] pairs. */
  row(y: number, cells: [number, string][], height?: number): PageBuilder;
  /** Successive lines of one cell, 16pt apart, starting at y. */
  lines(x: number, y: number, strs: string[], height?: number): PageBuilder;
  image(x: number, y: number, width: number, height: number, extra?: Partial<PageImage>): PageBuilder;
  link(x: number, y: number, width: number, height: number, url: string): PageBuilder;
}

export const CHAR_WIDTH = 5.6;

export function widthOf(str: string, height = 12): number {
  return str.length * CHAR_WIDTH * (height / 12);
}

export function newPage(number: number, width = 842, height = 595): PageBuilder {
  const page: PageModel = { number, width, height, texts: [], images: [], links: [] };
  const b: PageBuilder = {
    page,
    text(str, x, y, h = 12) {
      page.texts.push({ str, x, y, width: widthOf(str, h), height: h });
      return b;
    },
    row(y, cells, h = 12) {
      for (const [x, str] of cells) b.text(str, x, y, h);
      return b;
    },
    lines(x, y, strs, h = 12) {
      strs.forEach((s, i) => b.text(s, x, y - i * 16, h));
      return b;
    },
    image(x, y, width, height, extra = {}) {
      page.images.push({ x, y, width, height, pixelWidth: width * 2, pixelHeight: height * 2, ...extra });
      return b;
    },
    link(x, y, width, height, url) {
      page.links.push({ x, y, width, height, url });
      return b;
    },
  };
  return b;
}

export function doc(pages: PageBuilder[], info: DocumentInfo = {}): DocumentModel {
  return { info, pages: pages.map((p) => p.page) };
}

/** Column starts that imitate an InventoryBase landscape table. */
export const COL = { ref: 56, item: 96, checkIn: 288, checkOut: 543 } as const;

export function inventoryHeader(b: PageBuilder, y: number, heading?: string): PageBuilder {
  if (heading) b.text(heading, 330, y + 28, 14);
  return b.row(y, [
    [COL.ref, 'Ref'],
    [COL.item, 'Item'],
    [COL.checkIn, 'Condition at Check In'],
    [COL.checkOut, 'Condition at Check Out'],
  ], 11);
}

export function footer(b: PageBuilder, n: number, total: number): PageBuilder {
  return b.row(21, [[35, '1 Example Street, Testville'], [392, `Page ${n} of ${total}`], [759, '01/02/2030']], 9);
}
