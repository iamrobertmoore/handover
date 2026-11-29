// Two models must agree before a charge is struck: the rule, and the public sample's recorded runs scored with it.
import { describe, expect, it } from 'vitest';
import { replay, type RecordedCall } from '../ai/recorded';
import { agree, phoneRows, runSample, scoreRun, scoreVerdicts, verdictsOf, type PhoneLine } from './sample-key';
import SAMPLE_RUN from './sample-run.json';
import SAMPLE_RUN_CLOUD from './sample-run-cloud.json';
import IPHONE from './sample-run-iphone.json';

const phone = phoneRows(IPHONE.lines as PhoneLine[]);
const phoneVerdicts = phone.map((l) => l?.kind ?? null);
const recorded = async (calls: unknown, where: 'on_device' | 'cloud') =>
  verdictsOf(scoreRun((await runSample(replay(calls as RecordedCall[], Infinity).model, where)).lines).rows);

describe('agree', () => {
  it('strikes only when both say already recorded, and sends a difference to a person', () => {
    expect(agree('already', 'already')).toBe('already');
    expect(agree('already', 'new')).toBe('look');
    expect(agree('new', 'already')).toBe('look');
    expect(agree('worse', 'worse')).toBe('worse');
    expect(agree('worse', 'already')).toBe('look');
    expect(agree('new', 'new')).toBe('new');
    expect(agree(null, 'new')).toBe('new');
  });
});

describe("Apple's model on a real iPhone 17e (recorded 27 Nov, one run)", () => {
  it('pairs every key claim with a line the phone checked', () => {
    expect(phone.every(Boolean)).toBe(true);
    expect(phone.filter((l) => l?.by === 'code')).toHaveLength(4);
  });
  it('scores 11 of 13 right, 1 safe, 1 missed, no wrong strike', () => {
    const { counts, outcomes } = scoreVerdicts(phoneVerdicts);
    expect(counts).toEqual({ right: 11, safe: 1, missed: 1, 'wrong strike': 0, 'not read': 0 });
    // The miss is Bedroom Two: "Rubbing to paintwork above bed head" is on record; the phone said not recorded.
    expect(phone[outcomes.indexOf('missed')]?.itemRef).toBe('8.1');
  });
});

describe('two recorded models must agree, on the sample', () => {
  it("Nano and the iPhone: the iPhone's miss goes to a person, no wrong strike, nothing missed", async () => {
    const nano = await recorded(SAMPLE_RUN, 'on_device');
    expect(scoreVerdicts(nano).counts).toEqual({ right: 12, safe: 1, missed: 0, 'wrong strike': 0, 'not read': 0 });
    const both = nano.map((v, i) => agree(v, phoneVerdicts[i]));
    expect(scoreVerdicts(both).counts).toEqual({ right: 11, safe: 2, missed: 0, 'wrong strike': 0, 'not read': 0 });
  });
  it('Nano and the cloud', async () => {
    const nano = await recorded(SAMPLE_RUN, 'on_device');
    const cloud = await recorded(SAMPLE_RUN_CLOUD, 'cloud');
    expect(scoreVerdicts(cloud).counts.right).toBe(13);
    expect(scoreVerdicts(nano.map((v, i) => agree(v, cloud[i]))).counts).toEqual({ right: 12, safe: 1, missed: 0, 'wrong strike': 0, 'not read': 0 });
  });
});
