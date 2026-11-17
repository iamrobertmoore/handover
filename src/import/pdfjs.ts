// The thin pdf.js adapter: turns a PDF into the plain DocumentModel the parsers read. It does no
// parsing of its own. pdf.js is passed in so the browser can use its worker build and Node scripts
// the legacy build.

import type * as Pdfjs from 'pdfjs-dist';
import type { DocumentModel, PageImage, PageLink, PageModel, TextRun } from './model';
import { PdfObjectIndex, jpegFor } from './pdfBytes';
import { encodePng, type PixelKind } from './png';

export type PdfjsModule = Pick<typeof Pdfjs, 'getDocument' | 'OPS'>;

export interface ReadOptions {
  /** Copy photo bytes into the model (default true). Off is useful for quick summaries. */
  imageBytes?: boolean;
  onPage?: (done: number, total: number) => void;
}

type Matrix = [number, number, number, number, number, number];

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

function multiply(m: Matrix, n: number[]): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

/** Images are drawn into the unit square, so the CTM at paint time gives their box on the page. */
function unitSquareBox(m: Matrix): { x: number; y: number; width: number; height: number } {
  const xs = [m[4], m[0] + m[4], m[2] + m[4], m[0] + m[2] + m[4]];
  const ys = [m[5], m[1] + m[5], m[3] + m[5], m[1] + m[3] + m[5]];
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

interface DecodedImage {
  width: number;
  height: number;
  kind?: number;
  data?: Uint8Array;
  ref?: string;
}

type PdfPage = Awaited<ReturnType<Awaited<ReturnType<typeof Pdfjs.getDocument>['promise']>['getPage']>>;

function objectFor(page: PdfPage, id: string): Promise<DecodedImage | null> {
  const store = id.startsWith('g_') ? page.commonObjs : page.objs;
  return new Promise((resolve) => {
    try {
      store.get(id, (value: unknown) => resolve((value as DecodedImage) ?? null));
    } catch {
      resolve(null);
    }
  });
}

async function imageBytes(image: DecodedImage, index: PdfObjectIndex): Promise<Pick<PageImage, 'bytes' | 'mimeType'>> {
  const jpeg = image.ref ? await jpegFor(index, image.ref) : null;
  if (jpeg) return { bytes: jpeg, mimeType: 'image/jpeg' };
  if (image.data && (image.kind === 1 || image.kind === 2 || image.kind === 3)) {
    return { bytes: await encodePng(image.width, image.height, image.data, image.kind as PixelKind), mimeType: 'image/png' };
  }
  return {};
}

async function readImages(pdfjs: PdfjsModule, page: PdfPage, index: PdfObjectIndex | null): Promise<PageImage[]> {
  const { OPS } = pdfjs;
  const list = await page.getOperatorList();
  const images: PageImage[] = [];
  const stack: Matrix[] = [];
  let ctm: Matrix = IDENTITY;
  for (let i = 0; i < list.fnArray.length; i++) {
    const fn = list.fnArray[i];
    const args = list.argsArray[i] as unknown[];
    if (fn === OPS.save) stack.push(ctm);
    else if (fn === OPS.restore) ctm = stack.pop() ?? IDENTITY;
    else if (fn === OPS.transform) ctm = multiply(ctm, args as number[]);
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push(ctm);
      if (Array.isArray(args[0])) ctm = multiply(ctm, args[0] as number[]);
    } else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() ?? IDENTITY;
    else if (fn === OPS.paintImageXObject || fn === OPS.paintImageXObjectRepeat) {
      const decoded = await objectFor(page, args[0] as string);
      if (!decoded) continue;
      const image: PageImage = { ...unitSquareBox(ctm), objectRef: decoded.ref, pixelWidth: decoded.width, pixelHeight: decoded.height };
      if (index) Object.assign(image, await imageBytes(decoded, index));
      images.push(image);
    }
  }
  return images;
}

async function readLinks(page: PdfPage): Promise<PageLink[]> {
  const annotations = (await page.getAnnotations()) as { subtype?: string; rect?: number[]; url?: string; unsafeUrl?: string }[];
  return annotations.flatMap((a) => {
    const url = a.url ?? a.unsafeUrl;
    if (a.subtype !== 'Link' || !url || !a.rect) return [];
    const [x1, y1, x2, y2] = a.rect;
    return [{ x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1), url }];
  });
}

async function readTexts(page: PdfPage): Promise<TextRun[]> {
  const content = await page.getTextContent();
  return content.items.flatMap((item) => {
    if (!('str' in item) || item.str.trim() === '') return [];
    const [, , , , x, y] = item.transform as number[];
    return [{ str: item.str, x, y, width: item.width, height: item.height, font: item.fontName, eol: item.hasEOL }];
  });
}

export async function readPdf(pdfjs: PdfjsModule, data: Uint8Array, options: ReadOptions = {}): Promise<DocumentModel> {
  const wantBytes = options.imageBytes ?? true;
  // Built before pdf.js takes the buffer, which it may transfer to its worker.
  const index = wantBytes ? new PdfObjectIndex(data) : null;
  const task = pdfjs.getDocument({
    data: data.slice(),
    isOffscreenCanvasSupported: false,
    isImageDecoderSupported: false,
    disableFontFace: true,
    verbosity: 0,
  });
  const pdf = await task.promise;
  try {
    const meta = await pdf.getMetadata().catch(() => null);
    const info = (meta?.info ?? {}) as Record<string, unknown>;
    const text = (key: string) => (typeof info[key] === 'string' ? (info[key] as string) : undefined);
    const pages: PageModel[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const viewport = page.getViewport({ scale: 1 });
      pages.push({
        number: n,
        width: viewport.width,
        height: viewport.height,
        texts: await readTexts(page),
        images: await readImages(pdfjs, page, index),
        links: await readLinks(page),
      });
      page.cleanup();
      options.onPage?.(n, pdf.numPages);
    }
    return { info: { title: text('Title'), producer: text('Producer'), creator: text('Creator') }, pages };
  } finally {
    await task.destroy();
  }
}
