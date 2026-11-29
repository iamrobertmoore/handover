// Page images for the photographed-report reader, made in the browser: nothing is uploaded. A phone photo or a scan is
// redrawn as a JPEG no wider than 1600 px; a PDF with no text layer is drawn page by page with pdf.js.
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PageImage } from './photo-report';
import { toBase64 } from '../ai/photo-check';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const MAX_W = 1600;

function canvasJpeg(c: HTMLCanvasElement): string {
  return c.toDataURL('image/jpeg', 0.85).split(',')[1];
}

/** A photo or scan as one page. Throws with a plain reason when this browser can't decode the format (HEIC on most). */
export async function imagePage(file: File, page: number): Promise<PageImage> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new Error(`${file.name}: this browser can't open that photo format. Save it as a JPG or PNG and add it again.`);
  }
  const scale = Math.min(1, MAX_W / bmp.width);
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return { page, name: file.name, mimeType: 'image/jpeg', base64: canvasJpeg(c) };
}

/** Characters of real text in a PDF: a scan has next to none. */
export async function pdfTextChars(data: Uint8Array): Promise<number> {
  const pdf = await pdfjs.getDocument({ data: data.slice() }).promise;
  let n = 0;
  for (let p = 1; p <= pdf.numPages; p++) {
    const t = await (await pdf.getPage(p)).getTextContent();
    n += t.items.reduce((k, i) => k + ('str' in i ? i.str.trim().length : 0), 0);
  }
  return n;
}

/** Every page of a scanned PDF as an image, numbered from `first`. */
export async function pdfPages(file: File, first: number): Promise<PageImage[]> {
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const out: PageImage[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const vp = page.getViewport({ scale: MAX_W / page.getViewport({ scale: 1 }).width });
    const c = document.createElement('canvas');
    c.width = Math.round(vp.width);
    c.height = Math.round(vp.height);
    await page.render({ canvasContext: c.getContext('2d')!, viewport: vp, canvas: c } as never).promise;
    out.push({ page: first + p - 1, name: `${file.name}, page ${p}`, mimeType: 'image/jpeg', base64: canvasJpeg(c) });
  }
  return out;
}

/** The sample's page photos exactly as published, not redrawn, so a recorded reading matches them byte for byte. */
export async function samplePages(urls: string[], get: (u: string) => Promise<Response> = fetch): Promise<PageImage[]> {
  return Promise.all(
    urls.map(async (u, i) => ({ page: i + 1, name: u.split('/').pop()!, mimeType: 'image/jpeg', base64: toBase64(new Uint8Array(await (await get(u)).arrayBuffer())) })),
  );
}
