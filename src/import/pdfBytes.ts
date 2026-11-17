// Pulls a JPEG photo out of the PDF file exactly as the clerk's software stored it. pdf.js only hands
// back decoded pixels, and re-encoding them would make every photo larger and slightly worse, so for
// DCT-encoded images we find the image object in the raw bytes and copy its stream verbatim.

export interface RawStream {
  dict: string;
  data: Uint8Array;
}

const OBJECT_HEADER = /(?:^|[\s>])(\d+)\s+(\d+)\s+obj\b/g;

export class PdfObjectIndex {
  private readonly text: string;
  private readonly offsets = new Map<string, number>();

  constructor(private readonly bytes: Uint8Array) {
    // A single-byte decoding keeps string offsets equal to byte offsets.
    this.text = new TextDecoder('latin1').decode(bytes);
    for (const m of this.text.matchAll(OBJECT_HEADER)) {
      // Later definitions win, as they do in an incrementally updated PDF.
      this.offsets.set(`${m[1]} ${m[2]}`, (m.index ?? 0) + m[0].length);
    }
  }

  /** The text of a small object between "obj" and "endobj", for indirect lengths. */
  private body(key: string): string | null {
    const start = this.offsets.get(key);
    if (start === undefined) return null;
    const end = this.text.indexOf('endobj', start);
    return end < 0 ? null : this.text.slice(start, end);
  }

  stream(num: number, gen: number): RawStream | null {
    const start = this.offsets.get(`${num} ${gen}`);
    if (start === undefined) return null;
    const keyword = this.text.indexOf('stream', start);
    const endObj = this.text.indexOf('endobj', start);
    if (keyword < 0 || (endObj >= 0 && endObj < keyword)) return null;
    const dict = this.text.slice(start, keyword);
    let dataStart = keyword + 'stream'.length;
    if (this.text[dataStart] === '\r') dataStart += 1;
    if (this.text[dataStart] === '\n') dataStart += 1;
    const length = this.lengthOf(dict);
    let dataEnd = length !== null ? dataStart + length : this.text.indexOf('endstream', dataStart);
    if (dataEnd < dataStart || dataEnd > this.bytes.length) return null;
    if (length === null) {
      while (dataEnd > dataStart && (this.text[dataEnd - 1] === '\n' || this.text[dataEnd - 1] === '\r')) dataEnd -= 1;
    }
    return { dict, data: this.bytes.slice(dataStart, dataEnd) };
  }

  private lengthOf(dict: string): number | null {
    const m = dict.match(/\/Length\s+(\d+)(?:\s+(\d+)\s+R)?/);
    if (!m) return null;
    if (m[2] === undefined) return Number(m[1]);
    const body = this.body(`${m[1]} ${m[2]}`);
    const n = body ? Number(body.trim()) : NaN;
    return Number.isFinite(n) ? n : null;
  }
}

/** pdf.js names image objects "84R" (generation 0) or "84R2" (generation 2). */
export function parseObjectRef(ref: string): { num: number; gen: number } | null {
  const m = ref.match(/^(\d+)R(\d*)$/);
  return m ? { num: Number(m[1]), gen: m[2] ? Number(m[2]) : 0 } : null;
}

function isJpeg(data: Uint8Array): boolean {
  return data.length > 4 && data[0] === 0xff && data[1] === 0xd8;
}

async function inflate(data: Uint8Array): Promise<Uint8Array | null> {
  try {
    const stream = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('deflate'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return null;
  }
}

/**
 * The stored JPEG for an image object, or null when the image is not a DCT stream. Some PDF tools
 * deflate the JPEG again ([/FlateDecode /DCTDecode]); that outer layer is undone here.
 */
export async function jpegFor(index: PdfObjectIndex, ref: string): Promise<Uint8Array | null> {
  const parsed = parseObjectRef(ref);
  if (!parsed) return null;
  const raw = index.stream(parsed.num, parsed.gen);
  if (!raw) return null;
  if (/\/Filter\s*(?:\/DCTDecode|\[\s*\/DCTDecode\s*\])/.test(raw.dict)) return isJpeg(raw.data) ? raw.data : null;
  if (/\/Filter\s*\[\s*\/FlateDecode\s*\/DCTDecode\s*\]/.test(raw.dict)) {
    const inner = await inflate(raw.data);
    return inner && isJpeg(inner) ? inner : null;
  }
  return null;
}
