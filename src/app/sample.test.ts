// The sample flat end to end: Gemini Nano's recorded answers through every code check, as the recorded run shows it.
import { describe, expect, it } from 'vitest';
import { replay, type RecordedCall } from '../ai/recorded';
import { explainMatch } from '../ai/case';
import { checkLine, linesForNote, notesToRead, tally, type ClaimLine } from '../core/review';
import SAMPLE_RUN from './sample-run.json';
import { SAMPLE_CHECK_OUT, SAMPLE_EARLIER } from './sample';

async function run() {
  const { model } = replay(SAMPLE_RUN as RecordedCall[], Infinity);
  const lines: ClaimLine[] = [];
  for (const n of notesToRead(SAMPLE_CHECK_OUT)) lines.push(...(await linesForNote(model, n, SAMPLE_CHECK_OUT, [SAMPLE_EARLIER], () => {})));
  for (const l of lines) l.state = await checkLine(model, l, 'on_device', () => {});
  return lines;
}

describe('the sample flat', () => {
  it('gives the verdicts the recorded run shows', async () => {
    const lines = await run();
    const by = Object.fromEntries(lines.map((l) => [`${l.room} / ${l.item} / ${l.words}`, l.state.kind]));
    expect(by).toMatchSnapshot();
    expect(tally(lines)).toMatchSnapshot();
  });

  it("replays Gemini Nano's recorded 'why is this the same mark?' for every struck or kept-open line, and code passes each", async () => {
    const lines = await run();
    const { model } = replay(SAMPLE_RUN as RecordedCall[], Infinity);
    const matched = lines.filter((l) => l.state.kind === 'already' || l.state.kind === 'worse');
    expect(matched).toHaveLength(7);
    for (const l of matched) {
      const s = l.state as Extract<ClaimLine['state'], { kind: 'already' | 'worse' }>;
      const r = await explainMatch(model, { room: l.room, item: l.item, words: l.words, source: s.source, quote: s.quote });
      expect(r.match?.sentence, l.words).toBeTruthy();
    }
  });
});
