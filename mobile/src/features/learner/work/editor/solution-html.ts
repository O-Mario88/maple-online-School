/**
 * Typed work between the marks it is kept in and the page it is typed on. The page uses the browser's own tags, so its
 * Bold, Undo and the rest work on them; reading back takes only what the marks can say, whatever else was pasted in.
 */
import { type Block, type BlockKind, type Colour, COLOURS, isFraction, isPage, parseRuns, parseSolution, type Run, type RunStyle, withoutMath, writeRuns, writeSolution } from '@/lib/solution-text';

/** The font name that marks maths on the page; the stylesheet draws it. */
export const MATHS = 'Maple Maths';
/** Each pen on the page. The browser writes colours into the text, so they are plain values here. */
export type Pens = Readonly<Record<Colour, string>>;

const TAGS: Readonly<Record<Exclude<BlockKind, 'bullet' | 'number' | 'figure'>, string>> = { title: 'h1', heading: 'h2', paragraph: 'p', equation: 'pre' };
/** A caret needs somewhere to stand beside a fraction. */
const ZERO = '\u200B';

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function runsHtml(runs: readonly Run[], pens: Pens): string {
  return runs.map((r) => runHtml(r, pens)).join('');
}

function runHtml(r: Run, pens: Pens): string {
  let html = isFraction(r)
    ? `${ZERO}<span class="frac" contenteditable="false"><span class="num" contenteditable="true">${runsHtml(r.num, pens)}</span><span class="den" contenteditable="true">${runsHtml(r.den, pens)}</span></span>${ZERO}`
    : escapeHtml(r.text);
  if (r.sub) html = `<sub>${html}</sub>`;
  if (r.sup) html = `<sup>${html}</sup>`;
  if (r.math) html = `<font face="${MATHS}">${html}</font>`;
  if (r.italic) html = `<i>${html}</i>`;
  if (r.underline) html = `<u>${html}</u>`;
  if (r.bold) html = `<b>${html}</b>`;
  if (r.colour) html = `<font color="${pens[r.colour]}">${html}</font>`;
  return r.href ? `<a href="${escapeHtml(r.href)}">${html}</a>` : html;
}

export const lineHtml = (text: string, pens: Pens): string => runsHtml(parseRuns(text), pens);

/** The work as a page. `picture` is where a figure's picture is, when the assignment has it. */
export function solutionHtml(text: string, pens: Pens, picture: string): string {
  const out: string[] = [];
  let list: 'ul' | 'ol' | null = null;
  const close = () => {
    if (list) out.push(`</${list}>`);
    list = null;
  };
  for (const b of parseSolution(text)) {
    if (b.kind === 'bullet' || b.kind === 'number') {
      const tag = b.kind === 'bullet' ? 'ul' : 'ol';
      if (list !== tag) {
        close();
        out.push(tag === 'ol' && b.label !== '1' ? `<ol start="${b.label ?? 1}">` : `<${tag}>`);
        list = tag;
      }
      out.push(`<li>${runsHtml(b.runs, pens)}</li>`);
      continue;
    }
    close();
    if (b.kind === 'figure') {
      const alt = escapeHtml(b.alt ?? '');
      out.push(`<figure contenteditable="false" data-figure="${escapeHtml(b.figure ?? '')}" data-alt="${alt}">${picture ? `<img src="${escapeHtml(picture)}" alt="${alt}">` : alt}</figure>`);
    } else {
      const runs = b.kind === 'equation' ? withoutMath(b.runs) : b.runs;
      out.push(`<${TAGS[b.kind]}>${runsHtml(runs, pens)}</${TAGS[b.kind]}>`);
    }
  }
  close();
  return out.join('') || '<p><br></p>';
}

const isElement = (n: Node): n is HTMLElement => n.nodeType === 1;
const words = (s: string) => s.replace(/\u00A0/g, ' ').replace(/[\u200B\uFEFF]/g, '').replace(/[\n\r\t]/g, ' ');

/** The browser gives a colour back as #rrggbb or rgb(…); either way, the pen it is. */
function penOf(value: string, pens: Pens): Colour | undefined {
  const rgb = /rgb\((\d+), (\d+), (\d+)\)/.exec(value);
  const hex = rgb ? `#${rgb.slice(1).map((n) => Number(n).toString(16).padStart(2, '0')).join('')}` : value;
  return COLOURS.find((c) => pens[c].toLowerCase() === hex.toLowerCase());
}

function styleOf(el: HTMLElement, style: RunStyle, pens: Pens): RunStyle {
  const { colour: _pen, ...uncoloured } = style;
  switch (el.tagName) {
    case 'B':
    case 'STRONG':
      return { ...style, bold: true };
    case 'I':
    case 'EM':
      return { ...style, italic: true };
    case 'U':
      return { ...style, underline: true };
    case 'SUP':
      return { ...style, sup: true };
    case 'SUB':
      return { ...style, sub: true };
    case 'A': {
      const href = el.getAttribute('href') ?? '';
      return isPage(href) ? { ...style, href } : style;
    }
    case 'FONT': {
      const face = el.getAttribute('face')?.includes(MATHS) ? { math: true as const } : {};
      const color = el.getAttribute('color');
      if (!color) return { ...style, ...face };
      const pen = penOf(color, pens);
      return { ...uncoloured, ...face, ...(pen ? { colour: pen } : {}) };
    }
    default:
      return style;
  }
}

function readRuns(node: Node, style: RunStyle, pens: Pens): Run[] {
  if (!isElement(node)) return node.textContent ? textRun(node.textContent, style) : [];
  if (node.classList.contains('frac')) {
    const side = (name: string) => {
      const el = node.querySelector(`:scope > .${name}`);
      return el ? [...el.childNodes].flatMap((n) => readRuns(n, style, pens)) : [];
    };
    const [num, den] = [side('num'), side('den')];
    return num.length + den.length > 0 ? [{ num, den, ...style }] : [];
  }
  const inner = styleOf(node, style, pens);
  return [...node.childNodes].flatMap((n) => readRuns(n, inner, pens));
}

function textRun(raw: string, style: RunStyle): Run[] {
  const text = words(raw);
  return text ? [{ text, ...style }] : [];
}

const BLOCKS: Readonly<Record<string, BlockKind>> = { H1: 'title', H2: 'heading', H3: 'heading', H4: 'heading', P: 'paragraph', DIV: 'paragraph', PRE: 'equation', BLOCKQUOTE: 'paragraph', LI: 'bullet', UL: 'bullet', OL: 'number' };

/** What the page holds, as it is kept. */
export function readPage(root: HTMLElement, pens: Pens): string {
  return writeSolution(readBlocks(root, 'paragraph', pens));
}

/** A single line, such as the final answer. */
export function readLine(root: HTMLElement, pens: Pens): string {
  return writeRuns([...root.childNodes].flatMap((n) => readRuns(n, {}, pens))).trim();
}

function readBlocks(root: HTMLElement, kind: BlockKind, pens: Pens): Block[] {
  const out: Block[] = [];
  let line: Run[] = [];
  const end = () => {
    if (line.length > 0) out.push({ kind, runs: line });
    line = [];
  };
  let item = Number(root.getAttribute('start') ?? 1);
  for (const node of root.childNodes) {
    if (!isElement(node)) {
      line.push(...readRuns(node, {}, pens));
    } else if (node.tagName === 'BR') {
      end();
    } else if (node.tagName === 'FIGURE') {
      end();
      out.push({ kind: 'figure', runs: [], figure: node.dataset.figure ?? '', alt: node.dataset.alt ?? '' });
    } else if (BLOCKS[node.tagName]) {
      end();
      if (root.tagName === 'OL' && node.tagName === 'LI') {
        out.push(...readBlocks(node, 'number', pens).map((b) => ({ ...b, label: String(item) })));
        item += 1;
      } else {
        out.push(...readBlocks(node, BLOCKS[node.tagName], pens));
      }
    } else {
      line.push(...readRuns(node, {}, pens));
    }
  }
  end();
  return out;
}
