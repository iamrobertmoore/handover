// Layout helpers shared by the parsers: turning positioned text runs back into lines and paragraphs.

import { right, type TextRun } from './model';

export interface Line {
  y: number;
  x: number;
  right: number;
  runs: TextRun[];
  text: string;
}

/** Runs that carry visible text; pdf.js also emits empty and single-space spacer runs. */
export function visibleRuns(runs: TextRun[]): TextRun[] {
  return runs.filter((r) => r.str.trim() !== '');
}

export function byReadingOrder(a: TextRun, b: TextRun): number {
  return b.y - a.y || a.x - b.x;
}

/** Joins runs that sit on one baseline, adding a space only where there is a visible gap. */
export function joinRuns(runs: TextRun[]): string {
  const sorted = [...runs].sort((a, b) => a.x - b.x);
  let out = '';
  let prevRight: number | null = null;
  for (const r of sorted) {
    const s = r.str.trim();
    if (prevRight !== null && r.x - prevRight > 0.5 && !out.endsWith(' ')) out += ' ';
    out += s;
    prevRight = right(r);
  }
  return out;
}

/** Groups runs into lines. Runs whose baselines differ by less than `tolerance` points share a line. */
export function groupLines(runs: TextRun[], tolerance = 2.5): Line[] {
  const sorted = visibleRuns(runs).sort(byReadingOrder);
  const groups: TextRun[][] = [];
  for (const r of sorted) {
    const current = groups[groups.length - 1];
    if (current && Math.abs(current[0].y - r.y) < tolerance) current.push(r);
    else groups.push([r]);
  }
  return groups.map(toLine);
}

function toLine(runs: TextRun[]): Line {
  const ordered = [...runs].sort((a, b) => a.x - b.x);
  return {
    y: Math.max(...ordered.map((r) => r.y)),
    x: ordered[0].x,
    right: Math.max(...ordered.map(right)),
    runs: ordered,
    text: joinRuns(ordered),
  };
}

function averageCharWidth(line: Line): number {
  const chars = line.runs.reduce((n, r) => n + r.str.length, 0);
  const width = line.runs.reduce((n, r) => n + r.width, 0);
  return chars > 0 ? width / chars : 5;
}

/**
 * Rebuilds a cell's text from its lines. A line that stopped only because the next word would not fit
 * before `rightLimit` was wrapped by the layout, so it is joined with a space; any other break is the
 * clerk's own and is kept as a newline.
 */
export function joinCellLines(lines: Line[], rightLimit: number): string {
  let out = '';
  lines.forEach((line, i) => {
    if (i === 0) {
      out = line.text;
      return;
    }
    const prev = lines[i - 1];
    const nextWord = line.text.split(/\s+/)[0] ?? '';
    const charWidth = averageCharWidth(line);
    const wouldEnd = prev.right + charWidth + nextWord.length * charWidth;
    out += (wouldEnd > rightLimit ? ' ' : '\n') + line.text;
  });
  return out;
}

/**
 * A column's edge from the layout is generous. When some line in the column comes close to it, that
 * longest line shows where text really wraps; otherwise there is no evidence and the edge stands.
 */
export function wrapLimitFrom(edge: number, longest: number | undefined, evidence = 30, slack = 2): number {
  return longest !== undefined && longest >= edge - evidence ? Math.min(edge, longest + slack) : edge;
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

function iso(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Reads the first UK-style date in the text (day first): 23/09/2024, 5-9-2022, 05/September/2022. */
export function findUkDate(text: string): string | null {
  const numeric = text.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/);
  if (numeric) return iso(Number(numeric[3]), Number(numeric[2]), Number(numeric[1]));
  const named = text.match(/\b(\d{1,2})[\s/.-]+([A-Za-z]{3,9})[\s/.-]+(\d{4})\b/);
  if (named) {
    const month = MONTHS.findIndex((m) => m.startsWith(named[2].toLowerCase().slice(0, 3)));
    if (month >= 0) return iso(Number(named[3]), month + 1, Number(named[1]));
  }
  return null;
}

/** True when the text has letters and none of them are lower case. */
export function isAllCaps(text: string): boolean {
  return /[A-Z]/.test(text) && !/[a-z]/.test(text);
}

/** Drops page furniture: every run on the same baseline as a "Page 3 of 70", "Page 3/63" or "Page 3" marker. */
export function withoutFooter(runs: TextRun[]): TextRun[] {
  const marker = runs.find((r) => /^\s*Page\s+\d+(\s*(of|\/)\s*\d+)?\s*$/i.test(r.str));
  if (!marker) return runs;
  return runs.filter((r) => Math.abs(r.y - marker.y) > 3);
}
