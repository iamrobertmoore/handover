// "Photograph the old report": Gemini Nano reads each page photo on this device, and a person ticks what it read
// before any of it becomes the earlier record. See src/import/photo-report.ts for the three safeguards.
import { useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import type { ImportedReport } from '../import/types';
import { datesOf, entryId, readPage, toReport, type Entry, type PageImage, type PageReading } from '../import/photo-report';
import { imagesFrom, recordingImages, replay, speedFor, type RecordedCall } from '../ai/recorded';
import type { ImageModel } from '../ai/photo-check';
import { onDevicePageCheck, onDevicePageRead } from './firebase-app';
import PHOTO_RUN from './sample-photo-run.json';

export type PhotoMode = 'live' | 'recorded';

/** The whole recorded reading plays in about 8 seconds. */
const SPEED = (PHOTO_RUN as RecordedCall[]).length ? speedFor(PHOTO_RUN as RecordedCall[], 8_000) : 1;
export const hasRecordedReading = (PHOTO_RUN as RecordedCall[]).length > 0;

function models(mode: PhotoMode): { gate: ImageModel; read: ImageModel; skip?: () => void } {
  if (mode === 'recorded') {
    const r = replay(PHOTO_RUN as RecordedCall[], SPEED);
    const m = imagesFrom(r.model);
    return { gate: m, read: m, skip: r.skip };
  }
  if (import.meta.env.DEV && location.search.includes('record')) {
    // Dev only: keep every live answer so the sample's reading can be replayed where Gemini Nano isn't available.
    const calls: RecordedCall[] = [];
    const save = () => fetch('/eval-data/sample-photo-run.json', { method: 'POST', body: JSON.stringify(calls, null, 1) });
    const wrap = (m: ImageModel): ImageModel => {
      const rec = recordingImages(m, calls);
      return { generate: (p, i, s) => rec.generate(p, i, s).finally(save) };
    };
    return { gate: wrap(onDevicePageCheck), read: wrap(onDevicePageRead) };
  }
  return { gate: onDevicePageCheck, read: onDevicePageRead };
}

interface Props {
  pages: PageImage[];
  /** What these pages are, in a sentence ("the made-up sample's 2024 report, rendered and made to look like phone photos"). */
  about: string;
  mode: PhotoMode;
  onUse: (report: ImportedReport) => void;
  onBack: () => void;
}

export function PhotoRead({ pages, about, mode, onUse, onBack }: Props) {
  const [readings, setReadings] = useState<PageReading[]>([]);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [dates, setDates] = useState<{ checkIn: string; checkOut: string } | null>(null);
  const [skipped, setSkipped] = useState(false);
  const skipRef = useRef<(() => void) | undefined>(undefined);
  const urls = useMemo(() => pages.map((p) => `data:${p.mimeType};base64,${p.base64}`), [pages]);
  const done = readings.length === pages.length;

  useEffect(() => {
    const ctl = new AbortController();
    const m = models(mode);
    skipRef.current = m.skip;
    setReadings([]);
    (async () => {
      for (const p of pages) {
        const r = await readPage(m.gate, m.read, p, ctl.signal);
        if (ctl.signal.aborted) return;
        setReadings((rs) => [...rs, r]);
      }
    })();
    return () => ctl.abort();
  }, [pages, mode]);

  useEffect(() => {
    if (done && !dates) setDates(datesOf(readings));
  }, [done, dates, readings]);

  const kept = readings.filter((r) => r.kept);
  const entries = kept.reduce((n, r) => n + r.entries.length, 0);
  const disagreed = kept.reduce((n, r) => n + r.dropped, 0);
  const notTables = readings.filter((r) => !r.kept && !r.error).length;
  const toggle = (id: string) =>
    setTicked((t) => {
      const n = new Set(t);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const tickPage = (r: PageReading, on: boolean) =>
    setTicked((t) => {
      const n = new Set(t);
      r.entries.forEach((_, i) => (on ? n.add(entryId(r.page, i)) : n.delete(entryId(r.page, i))));
      return n;
    });

  return (
    <main className="photo-read">
      <button className="link back" onClick={onBack}>
        ← other reports
      </button>
      <h1>Gemini Nano reads the photographed report</h1>
      <p className="lede">
        On this device, page by page: first it checks the page is an inventory table, then it reads it twice and keeps only what both reads
        agree on, word for word. You tick what it got right. Only ticked lines become the earlier record.
      </p>
      <p className="about">{about}</p>
      {mode === 'recorded' ? (
        <section className="replay-banner" aria-label="About this reading">
          <p>
            <b>This is Gemini Nano’s own reading of these pages, replayed.</b> Your browser can’t run Gemini Nano, so these are its answers, recorded
            in Chrome on a laptop, put through the same checks here{SPEED > 1 ? `, ${Math.round(SPEED)} times faster than they came` : ''}. Nothing is
            sent anywhere.
          </p>
        </section>
      ) : null}

      <div className="status-box">
        <p className={`status ${done ? 'done' : mode === 'recorded' ? 'recorded' : ''}`} role="status">
          {done ? (
            <span>
              {kept.length} of {pages.length} pages read{notTables ? `, ${notTables} not an inventory table` : ''}. {entries} lines both reads agree on
              {disagreed ? `; ${disagreed} that only one read gave were left out` : ''}.
            </span>
          ) : (
            <>
              <span>{mode === 'recorded' ? 'Replaying Gemini Nano’s reading' : 'Gemini Nano is reading on this device'}</span>
              <span className="count">
                page {Math.min(readings.length + 1, pages.length)} of {pages.length}
              </span>
              <span className="bar" style={{ '--p': readings.length / pages.length } as React.CSSProperties} aria-hidden="true" />
            </>
          )}
        </p>
        {mode === 'recorded' && !done && !skipped ? (
          <p className="pace">
            <button className="link" onClick={() => (skipRef.current?.(), setSkipped(true))}>
              Skip to the result
            </button>
          </p>
        ) : null}
      </div>

      {pages.map((p, i) => (
        <Page key={p.page} image={urls[i]} page={p} reading={readings.find((r) => r.page === p.page)} ticked={ticked} onToggle={toggle} onTickPage={tickPage} />
      ))}

      {done ? (
        <section className={`photo-use${ticked.size ? ' stuck' : ''}`} aria-label="Use the reading">
          <div className="dates">
            <label>
              Tenancy began
              <input type="date" value={dates?.checkIn ?? ''} onChange={(e) => setDates((d) => ({ checkIn: e.target.value, checkOut: d?.checkOut ?? '' }))} />
            </label>
            <label>
              Report dated
              <input type="date" value={dates?.checkOut ?? ''} onChange={(e) => setDates((d) => ({ checkIn: d?.checkIn ?? '', checkOut: e.target.value }))} />
            </label>
          </div>
          <button className="primary big" disabled={!ticked.size} onClick={() => onUse(toReport(readings, ticked, dates ?? { checkIn: '', checkOut: '' }, 'Photographed report'))}>
            {ticked.size ? `Use the ${ticked.size} ticked line${ticked.size === 1 ? '' : 's'} as the earlier report` : 'Tick the lines Gemini Nano got right'}
          </button>
          <small>Each struck mark that quotes one of these lines will say it was read by Gemini Nano from a photo of the page.</small>
        </section>
      ) : null}
    </main>
  );
}

function Page({ image, page, reading, ticked, onToggle, onTickPage }: { image: string; page: PageImage; reading?: PageReading; ticked: Set<string>; onToggle: (id: string) => void; onTickPage: (r: PageReading, on: boolean) => void }) {
  const rooms = useMemo(() => {
    const out: { room: string; rows: { e: Entry; id: string }[] }[] = [];
    reading?.entries.forEach((e, i) => {
      const last = out[out.length - 1];
      const row = { e, id: entryId(page.page, i) };
      if (last && last.room === (e.room || 'No room heading')) last.rows.push(row);
      else out.push({ room: e.room || 'No room heading', rows: [row] });
    });
    return out;
  }, [reading, page.page]);
  const all = reading?.entries.length ? reading.entries.every((_, i) => ticked.has(entryId(page.page, i))) : false;
  const skipped = reading && !reading.kept;
  return (
    <section className={`photo-page ${skipped ? 'skipped' : ''}`} aria-label={`Page ${page.page}`}>
      <figure>
        <img src={image} alt={`Page ${page.page} as photographed`} />
        <figcaption>Page {page.page}</figcaption>
      </figure>
      <div className="reading">
        {!reading ? (
          <p className="wait">Waiting for Gemini Nano…</p>
        ) : reading.error ? (
          <p className="wait">Gemini Nano couldn’t read this page ({reading.error}). Left out.</p>
        ) : skipped ? (
          <p className="wait">
            <b>Not an inventory table.</b> Gemini Nano’s page check said so, so the page wasn’t read and nothing on it can become part of the record.
          </p>
        ) : (
          <>
            <div className="reading-head">
              <p>
                <b>{reading.entries.length}</b> line{reading.entries.length === 1 ? '' : 's'} both reads agree on
                {reading.dropped ? `, ${reading.dropped} left out` : ''}
              </p>
              {reading.entries.length ? (
                <button className="link" onClick={() => onTickPage(reading, !all)}>
                  {all ? 'Untick this page' : 'Tick all on this page'}
                </button>
              ) : null}
            </div>
            {rooms.map((r, k) => (
              <div key={k} className="read-room">
                <h3>{r.room}</h3>
                <ul>
                  {r.rows.map(({ e, id }) => (
                    <li key={id}>
                      <label>
                        <input type="checkbox" checked={ticked.has(id)} onChange={() => onToggle(id)} />
                        <span className="read-item">{e.item}</span>
                        <span className="read-notes">
                          {e.atCheckIn ? (
                            <span>
                              <em>At check-in</em> {e.atCheckIn}
                            </span>
                          ) : null}
                          {e.atCheckOut ? (
                            <span>
                              <em>At check-out</em> {e.atCheckOut}
                            </span>
                          ) : null}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </>
        )}
      </div>
    </section>
  );
}
