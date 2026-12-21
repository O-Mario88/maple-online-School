/**
 * The text a learner's typed work is kept as: plain text with light marks, never HTML, so it is safe to show to a
 * teacher. The API reads the same marks (api/internal/solutiontext), and says what each one is.
 */

export type BlockKind = 'paragraph' | 'title' | 'heading' | 'bullet' | 'number' | 'equation' | 'figure';

/** The pens a learner can write with. */
export const COLOURS = ['blue', 'red', 'green', 'orange', 'purple', 'grey'] as const;
export type Colour = (typeof COLOURS)[number];

export interface RunStyle {
  readonly bold?: true;
  readonly italic?: true;
  readonly underline?: true;
  readonly math?: true;
  readonly sup?: true;
  readonly sub?: true;
  readonly colour?: Colour;
  readonly href?: string;
}
export interface TextRun extends RunStyle {
  readonly text: string;
}
export interface FractionRun extends RunStyle {
  readonly num: readonly Run[];
  readonly den: readonly Run[];
}
/** Text drawn one way, or a fraction. */
export type Run = TextRun | FractionRun;

/** One line of the work. A numbered item has its label; a figure names a picture of the assignment. */
export interface Block {
  readonly kind: BlockKind;
  readonly runs: readonly Run[];
  readonly label?: string;
  readonly figure?: string;
  readonly alt?: string;
}

const MARKS = '\\*_$^{}[]';
const OPENERS = '\\*_$^{[';
/** How far marks may sit inside marks, and how far one may run before it closes. */
const MAX_DEPTH = 6;
const MAX_REACH = 4000;
const NUMBERED = /^(\d{1,3})\. (.*)$/;
const FIGURE = /^!\[([^\]]*)\]\(([a-z][a-z0-9-]*)\)$/;
const PAGE = /^https?:\/\/[^\s()<>"]+$/;
const FRACTION = '\\frac{';

export const isFraction = (run: Run): run is FractionRun => 'num' in run;
export const isPage = (address: string): boolean => PAGE.test(address);

/** The work's lines, leaving out the empty ones. */
export function parseSolution(text: string): Block[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map(parseBlock);
}

const LINE_MARKS: readonly { mark: string; kind: BlockKind }[] = [
  { mark: '# ', kind: 'title' },
  { mark: '## ', kind: 'heading' },
  { mark: '• ', kind: 'bullet' },
];

function parseBlock(line: string): Block {
  const marked = LINE_MARKS.find((m) => line.startsWith(m.mark));
  if (marked) return { kind: marked.kind, runs: parseRuns(line.slice(marked.mark.length)) };
  if (line.startsWith('$$')) return { kind: 'equation', runs: parseRuns(line.slice(2).trim(), { math: true }) };
  const figure = FIGURE.exec(line);
  if (figure) return { kind: 'figure', runs: [], alt: figure[1], figure: figure[2] };
  const numbered = NUMBERED.exec(line);
  if (numbered) return { kind: 'number', label: numbered[1], runs: parseRuns(numbered[2]) };
  return { kind: 'paragraph', runs: parseRuns(line) };
}

const escaped = (s: string, i: number) => s[i] === '\\' && i + 1 < s.length && MARKS.includes(s[i + 1]);

/** The marks within a line. */
export function parseRuns(s: string, style: RunStyle = {}, depth = 0): Run[] {
  const out: Run[] = [];
  let plain = '';
  const flush = () => {
    if (plain) out.push({ text: plain, ...style });
    plain = '';
  };
  for (let i = 0; i < s.length; ) {
    if (escaped(s, i)) {
      plain += s[i + 1];
      i += 2;
      continue;
    }
    const found = depth < MAX_DEPTH && OPENERS.includes(s[i]) ? parseMark(s.slice(i, i + 2 * MAX_REACH), style, depth) : null;
    if (found) {
      flush();
      out.push(...found.runs);
      i += found.size;
    } else {
      plain += s[i];
      i += 1;
    }
  }
  flush();
  return out;
}

interface Mark {
  readonly runs: Run[];
  readonly size: number;
}

/** The mark `s` opens with and how much of it that takes, or null when it isn't a whole mark. */
function parseMark(s: string, style: RunStyle, depth: number): Mark | null {
  const between = (open: number, close: string, add: RunStyle): Mark | null => {
    const end = closing(s, open, close);
    return end <= open ? null : { runs: parseRuns(s.slice(open, end), { ...style, ...add }, depth + 1), size: end + close.length };
  };
  if (s.startsWith('**')) return between(2, '**', { bold: true });
  if (s.startsWith('__')) return between(2, '__', { underline: true });
  if (s[0] === '*' && s.length > 1 && s[1] !== ' ') return between(1, '*', { italic: true });
  if (s[0] === '$') return between(1, '$', { math: true });
  if (s.startsWith('^{')) return between(2, '}', { sup: true });
  if (s.startsWith('_{')) return between(2, '}', { sub: true });
  if (s.startsWith(FRACTION)) return parseFraction(s, style, depth);
  if (s[0] === '{') {
    const colour = COLOURS.find((c) => s.startsWith(`{${c}:`));
    return colour ? between(colour.length + 2, '}', { colour }) : null;
  }
  return s[0] === '[' ? parseLink(s, style, depth) : null;
}

function parseLink(s: string, style: RunStyle, depth: number): Mark | null {
  const end = closing(s, 1, '](');
  const stop = end < 0 ? -1 : s.indexOf(')', end);
  if (stop < 0) return null;
  const href = s.slice(end + 2, stop);
  return isPage(href) ? { runs: parseRuns(s.slice(1, end), { ...style, href }, depth + 1), size: stop + 1 } : null;
}

function parseFraction(s: string, style: RunStyle, depth: number): Mark | null {
  const mid = closing(s, FRACTION.length, '}');
  if (mid < 0 || s[mid + 1] !== '{') return null;
  const end = closing(s, mid + 2, '}');
  if (end < 0) return null;
  const run = { num: parseRuns(s.slice(FRACTION.length, mid), style, depth + 1), den: parseRuns(s.slice(mid + 2, end), style, depth + 1), ...style };
  return { runs: [run], size: end + 1 };
}

/** Where `mark` next stands, passing over escaped characters and whole {…} groups; -1 when it doesn't. */
function closing(s: string, from: number, mark: string): number {
  let depth = 0;
  const stop = Math.min(s.length, from + MAX_REACH);
  for (let i = from; i < stop; i += 1) {
    if (escaped(s, i)) i += 1;
    else if (depth === 0 && s.startsWith(mark, i)) return i;
    else if (s[i] === '{') depth += 1;
    else if (s[i] === '}' && depth > 0) depth -= 1;
  }
  return -1;
}

/** The runs of an equation, whose whole line is maths, without saying so on each. */
export function withoutMath(runs: readonly Run[]): Run[] {
  return runs.map((run) => {
    const { math: _math, ...rest } = run;
    return isFraction(run) ? { ...(rest as FractionRun), num: withoutMath(run.num), den: withoutMath(run.den) } : (rest as TextRun);
  });
}

const LINE_PREFIX: Record<Exclude<BlockKind, 'figure' | 'number'>, string> = { paragraph: '', title: '# ', heading: '## ', bullet: '• ', equation: '$$ ' };

/** The lines as they are kept. */
export function writeSolution(blocks: readonly Block[]): string {
  return blocks.map(writeBlock).filter((line) => line.trim()).join('\n');
}

function writeBlock(b: Block): string {
  if (b.kind === 'figure') return `![${(b.alt ?? '').replace(/[[\]]/g, '')}](${b.figure ?? ''})`;
  if (b.kind === 'equation') {
    const runs = writeRuns(withoutMath(b.runs));
    return runs.trim() ? LINE_PREFIX.equation + runs : '';
  }
  const runs = writeRuns(b.runs);
  if (!runs.trim()) return '';
  return (b.kind === 'number' ? `${b.label ?? '1'}. ` : LINE_PREFIX[b.kind]) + runs;
}

const escapeMarks = (text: string) => text.replace(/[\\*_$^{}[\]]/g, '\\$&');

/** The wrappers of a mark, outermost first. */
const WRAPS: readonly { on: (r: RunStyle) => boolean; open: (r: RunStyle) => string; close: (r: RunStyle) => string }[] = [
  { on: (r) => Boolean(r.href), open: () => '[', close: (r) => `](${r.href ?? ''})` },
  { on: (r) => Boolean(r.colour), open: (r) => `{${r.colour ?? ''}:`, close: () => '}' },
  { on: (r) => Boolean(r.bold), open: () => '**', close: () => '**' },
  { on: (r) => Boolean(r.underline), open: () => '__', close: () => '__' },
  { on: (r) => Boolean(r.italic), open: () => '*', close: () => '*' },
  { on: (r) => Boolean(r.math), open: () => '$', close: () => '$' },
  { on: (r) => Boolean(r.sup), open: () => '^{', close: () => '}' },
  { on: (r) => Boolean(r.sub), open: () => '_{', close: () => '}' },
];
/** Marks that take in a neighbour drawn the same way, so "$x + ^{2}$" is one piece of maths. */
const STYLE_KEYS = ['href', 'colour', 'bold', 'underline', 'italic', 'math'] as const;

const sameStyle = (a: RunStyle, b: RunStyle) => STYLE_KEYS.every((k) => a[k] === b[k]);

export function writeRuns(runs: readonly Run[]): string {
  const groups: Run[][] = [];
  for (const run of runs) {
    const last = groups.at(-1);
    if (last && sameStyle(last[0], run)) last.push(run);
    else groups.push([run]);
  }
  return groups.map(writeGroup).join('');
}

function writeGroup(runs: readonly Run[]): string {
  const style = runs[0];
  const outer = WRAPS.filter((w) => w.on({ ...style, sup: undefined, sub: undefined }));
  const inner = runs.map((r) => writeRun(r)).join('');
  // Marks hold words, so spaces at their ends stay outside: "**a** b", never "**a **b".
  const [, before, words, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner) ?? ['', '', inner, ''];
  if (!words || outer.length === 0) return inner;
  return before + outer.map((w) => w.open(style)).join('') + words + [...outer].reverse().map((w) => w.close(style)).join('') + after;
}

function writeRun(run: Run): string {
  const text = isFraction(run) ? `${FRACTION}${writeRuns(run.num.map(bare(run)))}}{${writeRuns(run.den.map(bare(run)))}}` : escapeMarks(run.text);
  if (run.sup) return `^{${text}}`;
  return run.sub ? `_{${text}}` : text;
}

/** A fraction's parts carry the fraction's own style already; only what they add is written again. */
const bare = (outer: RunStyle) => (run: Run): Run => {
  const kept = { ...run } as Record<string, unknown>;
  for (const key of STYLE_KEYS) if (kept[key] === outer[key]) delete kept[key];
  return kept as unknown as Run;
};

const RAISED: Readonly<Record<string, string>> = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '−': '⁻', '-': '⁻', n: 'ⁿ' };
const LOWERED: Readonly<Record<string, string>> = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉', '+': '₊', '−': '₋', '-': '₋' };
const swap = (text: string, by: Readonly<Record<string, string>>) => [...text].map((c) => by[c] ?? c).join('');
const part = (text: string) => (/[ +]/.test(text) ? `(${text})` : text);

/** A line's words alone, as they are written on one line. */
export function plainRuns(runs: readonly Run[]): string {
  return runs
    .map((r) => {
      if (isFraction(r)) return `${part(plainRuns(r.num))}/${part(plainRuns(r.den))}`;
      if (r.sup) return swap(r.text, RAISED);
      return r.sub ? swap(r.text, LOWERED) : r.text;
    })
    .join('');
}

/** Whether there is writing in the work beyond its headings and pictures. */
export function hasWriting(text: string): boolean {
  return parseSolution(text).some((b) => !['title', 'heading', 'figure'].includes(b.kind) && plainRuns(b.runs).trim() !== '');
}
