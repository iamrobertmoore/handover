// A plain, serialisable picture of a PDF: what the pdf.js adapter produces and what every parser reads.
// Coordinates are PDF user space in points: origin bottom-left, y grows upwards. For text, (x, y) is the
// start of the baseline; for boxes, (x, y) is the bottom-left corner.

export interface TextRun {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  font?: string;
  /** pdf.js hasEOL. Word exports set it on lines that wrap within a paragraph, and only on those. */
  eol?: boolean;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PageImage extends Box {
  /** PDF object reference ("84R"), so repeated logos can be told apart from distinct photos. */
  objectRef?: string;
  pixelWidth: number;
  pixelHeight: number;
  bytes?: Uint8Array;
  mimeType?: 'image/jpeg' | 'image/png';
}

export interface PageLink extends Box {
  url: string;
}

export interface PageModel {
  /** 1-based page number. */
  number: number;
  width: number;
  height: number;
  texts: TextRun[];
  images: PageImage[];
  links: PageLink[];
}

export interface DocumentInfo {
  title?: string;
  producer?: string;
  creator?: string;
}

export interface DocumentModel {
  info: DocumentInfo;
  pages: PageModel[];
}

export function right(b: { x: number; width: number }): number {
  return b.x + b.width;
}

export function top(b: Box): number {
  return b.y + b.height;
}

export function centreX(b: { x: number; width: number }): number {
  return b.x + b.width / 2;
}

/** Vertical middle of a text run, using its font height above the baseline. */
export function textMidY(t: TextRun): number {
  return t.y + t.height / 2;
}

export function containsPoint(b: Box, x: number, y: number, slack = 0): boolean {
  return x >= b.x - slack && x <= right(b) + slack && y >= b.y - slack && y <= top(b) + slack;
}

export function overlapArea(a: Box, b: Box): number {
  const w = Math.min(right(a), right(b)) - Math.max(a.x, b.x);
  const h = Math.min(top(a), top(b)) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}
