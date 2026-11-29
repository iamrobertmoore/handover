// The sample's 2024 report as page photos: Gemini Nano's recorded reading (sample-photo-run.json, recorded on the
// device in Chrome) replayed through the same safeguards, against the report it was printed from.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { imagesFrom, replay, type RecordedCall } from '../ai/recorded';
import { toBase64 } from '../ai/photo-check';
import { earlierRecordsFor } from '../core/match';
import { entryId, readPage, toReport, type PageReading } from '../import/photo-report';
import RUN from './sample-photo-run.json';
import { SAMPLE_CHECK_OUT, SAMPLE_EARLIER } from './sample';

const pages = [1, 2, 3, 4].map((n) => ({ page: n, name: `report-2024-p${n}.jpg`, mimeType: 'image/jpeg', base64: toBase64(new Uint8Array(readFileSync(`public/sample/report-2024-p${n}.jpg`))) }));

async function readAll(): Promise<PageReading[]> {
  const m = imagesFrom(replay(RUN as RecordedCall[], Infinity).model);
  const out: PageReading[] = [];
  for (const p of pages) out.push(await readPage(m, m, p, new AbortController().signal));
  return out;
}

describe("the sample's photographed report", () => {
  it('drops the terms page and keeps every inventory line both reads agree on, word for word', async () => {
    const r = await readAll();
    expect(r.map((x) => x.kept)).toEqual([true, true, true, false]);
    const got = r.flatMap((x) => x.entries.map((e) => `${e.room}|${e.item}|${e.atCheckIn}|${e.atCheckOut}`));
    const want = SAMPLE_EARLIER.rooms.flatMap((room) => room.items.map((i) => `${room.name}|${i.name}|${i.atCheckIn}|${i.atCheckOut}`));
    expect(got).toEqual(want);
    expect(r.reduce((n, x) => n + x.dropped, 0)).toBe(0);
  });
  it('gives the same earlier records as the text sample, so a strike quotes the same words', async () => {
    const r = await readAll();
    const all = new Set(r.flatMap((x) => x.entries.map((_, i) => entryId(x.page, i))));
    const photo = toReport(r, all, { checkIn: r[0].check!.checkIn, checkOut: r[0].check!.checkOut });
    for (const room of SAMPLE_CHECK_OUT.rooms)
      for (const item of room.items) {
        const a = earlierRecordsFor(SAMPLE_CHECK_OUT, room.ref, item.ref, [SAMPLE_EARLIER]).map(({ source, text }) => ({ source, text }));
        const b = earlierRecordsFor(SAMPLE_CHECK_OUT, room.ref, item.ref, [photo]).map(({ source, text }) => ({ source, text }));
        expect(b).toEqual(a);
      }
  });
});
