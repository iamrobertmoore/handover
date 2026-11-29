// The sample flat end to end: Gemini Nano's recorded answers through every code check, as the recorded run shows it.
import { describe, expect, it } from 'vitest';
import { replay, type RecordedCall } from '../ai/recorded';
import { explainMatch } from '../ai/case';
import { outcome, runSample, scoreRun, SAMPLE_KEY } from './sample-key';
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

  it("replays Gemini Nano's recorded 'why is this the same mark?': no model on the 3 lines with the same words in both reports, 3 of the other 4 pass, Bedroom Two without one", async () => {
    const lines = await run();
    const { model } = replay(SAMPLE_RUN as RecordedCall[], Infinity);
    const matched = lines.filter((l) => l.state.kind === 'already' || l.state.kind === 'worse');
    expect(matched).toHaveLength(7);
    const passed: string[] = [];
    for (const l of matched) {
      const s = l.state as Extract<ClaimLine['state'], { kind: 'already' | 'worse' }>;
      const r = await explainMatch(model, { room: l.room, item: l.item, words: l.words, source: s.source, quote: s.quote });
      if (r.match) passed.push(l.room);
    }
    expect(passed).toEqual(['Front Door and Entrance Hall', 'Front Door and Entrance Hall', 'Bathroom']);
    expect(passed).not.toContain('Bedroom Two (Rear)');
    expect(passed).not.toContain('Bedroom One (Front)');
  });

  it('scores the recorded run against the published answer key', async () => {
    const { model } = replay(SAMPLE_RUN as RecordedCall[], Infinity);
    const run = await runSample(model, 'on_device');
    const s = scoreRun(run.lines);
    expect(s.counts).toEqual({ right: 12, safe: 1, missed: 0, 'wrong strike': 0, 'not read': 0 });
    expect(s.extra).toHaveLength(0);
    expect(s.rows.find((r) => r.outcome === 'safe')?.key.checkOut).toBe('3x screw holes above skirting');
    // Ceiling, grease and limescale use the same words in both reports, so no model is asked; 3 of the other 4 pass.
    expect(run.explained).toHaveLength(4);
    expect(run.explained.filter((e) => e.match)).toHaveLength(3);
  });

  it('never counts a strike on a maybe or a milder record as anything but wrong', () => {
    expect(outcome('maybe', 'already')).toBe('wrong strike');
    expect(outcome('milder', 'already')).toBe('wrong strike');
    expect(outcome('not on record', 'already')).toBe('wrong strike');
    expect(outcome('on record', 'new')).toBe('missed');
    expect(outcome('on record', 'worse')).toBe('safe');
    expect(SAMPLE_KEY).toHaveLength(13);
  });
});
