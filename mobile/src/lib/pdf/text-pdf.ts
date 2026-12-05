/**
 * A small text-only PDF: sections of paragraphs set in Helvetica on A4 pages, each section starting a new page
 * and running onto more when it is long, with an outline (units and their chapters) that a reader shows as the
 * book's contents. The design build makes its sample books with it, so Maple's reader opens them as it opens a
 * real book; it is not for anything a learner downloads.
 */

export type ParagraphStyle = 'title' | 'heading' | 'body' | 'meta';

export interface TextParagraph {
  text: string;
  style: ParagraphStyle;
}

export interface TextSection {
  paragraphs: readonly TextParagraph[];
}

/** An outline entry opening a section's first page, with its own entries under it. */
export interface TextOutline {
  title: string;
  section: number;
  children?: readonly TextOutline[];
}

export interface TextBook {
  title: string;
  sections: readonly TextSection[];
  outline: readonly TextOutline[];
}

export interface TextPdf {
  bytes: Uint8Array;
  pages: number;
  /** The page each section starts on, from 1. */
  sectionStarts: number[];
}

const PAGE = { width: 595, height: 842, margin: 64 } as const;
const LEADING = 1.4;
const INK = '0.11 0.16 0.25 rg';
const MUTED = '0.36 0.41 0.49 rg';

/** Each style's size, font, colour and space above, and its characters' average width in ems for wrapping. */
const LOOK: Readonly<Record<ParagraphStyle, { size: number; font: 'F1' | 'F2'; color: string; before: number; em: number }>> = {
  title: { size: 22, font: 'F2', color: INK, before: 0, em: 0.58 },
  heading: { size: 14, font: 'F2', color: INK, before: 12, em: 0.58 },
  body: { size: 11.5, font: 'F1', color: INK, before: 7, em: 0.52 },
  meta: { size: 10, font: 'F1', color: MUTED, before: 4, em: 0.52 },
};

/** Characters outside Latin-1 that WinAnsi places elsewhere; anything else unknown becomes "?". */
const WIN_ANSI: Readonly<Record<string, number>> = {
  '‘': 0x91,
  '’': 0x92,
  '“': 0x93,
  '”': 0x94,
  '•': 0x95,
  '–': 0x96,
  '—': 0x97,
  '…': 0x85,
  '€': 0x80,
};

interface Line {
  text: string;
  style: ParagraphStyle;
  y: number;
}

interface Numbered {
  entry: TextOutline;
  id: number;
  kids: Numbered[];
}

/** Words wrapped to the column's width for a style. */
function wrap(text: string, style: ParagraphStyle): string[] {
  const look = LOOK[style];
  const fits = Math.floor((PAGE.width - 2 * PAGE.margin) / (look.size * look.em));
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > fits && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** The book's pages as lines placed on them, and the page each section starts on. */
function layout(sections: readonly TextSection[]): { pages: Line[][]; starts: number[] } {
  const pages: Line[][] = [];
  const starts: number[] = [];
  for (const section of sections) {
    let page: Line[] = [];
    pages.push(page);
    starts.push(pages.length);
    let y = PAGE.height - PAGE.margin;
    for (const p of section.paragraphs) {
      const look = LOOK[p.style];
      const step = look.size * LEADING;
      if (page.length) y -= look.before;
      for (const text of wrap(p.text, p.style)) {
        if (y - step < PAGE.margin) {
          page = [];
          pages.push(page);
          y = PAGE.height - PAGE.margin;
        }
        y -= step;
        page.push({ text, style: p.style, y });
      }
    }
  }
  return { pages, starts };
}

/** A string for a content stream: WinAnsi bytes, with brackets and backslashes escaped and the rest octal. */
function pdfString(text: string): string {
  let out = '';
  for (const ch of text) {
    const code = WIN_ANSI[ch] ?? ch.codePointAt(0) ?? 0;
    const byte = code <= 0xff ? code : 0x3f;
    if (byte === 0x28 || byte === 0x29 || byte === 0x5c) out += `\\${String.fromCharCode(byte)}`;
    else if (byte < 0x20 || byte > 0x7e) out += `\\${byte.toString(8).padStart(3, '0')}`;
    else out += String.fromCharCode(byte);
  }
  return out;
}

/** A title for the outline or document info: UTF-16 with its byte-order mark, so any character shows. */
function unicodeString(text: string): string {
  let hex = 'FEFF';
  for (let i = 0; i < text.length; i += 1) hex += text.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0');
  return `<${hex}>`;
}

function pageStream(lines: readonly Line[]): string {
  return lines
    .map((l) => {
      const look = LOOK[l.style];
      return `BT /${look.font} ${look.size} Tf ${look.color} 1 0 0 1 ${PAGE.margin} ${l.y.toFixed(2)} Tm (${pdfString(l.text)}) Tj ET`;
    })
    .join('\n');
}

/** Numbers the outline's entries depth first, after the objects already numbered. */
function numberOutline(entries: readonly TextOutline[], next: () => number): Numbered[] {
  return entries.map((entry) => {
    const id = next();
    return { entry, id, kids: numberOutline(entry.children ?? [], next) };
  });
}

function count(items: readonly Numbered[]): number {
  return items.reduce((n, i) => n + 1 + count(i.kids), 0);
}

/** The outline entries' objects, each linked to its parent, its neighbours and the page its section starts on. */
function outlineObjects(items: readonly Numbered[], parent: number, pageIds: readonly number[], starts: readonly number[]): [number, string][] {
  return items.flatMap((item, i) => {
    const page = pageIds[(starts[item.entry.section] ?? 1) - 1];
    const links = [
      `/Title ${unicodeString(item.entry.title)}`,
      `/Parent ${parent} 0 R`,
      i > 0 ? `/Prev ${items[i - 1].id} 0 R` : '',
      i < items.length - 1 ? `/Next ${items[i + 1].id} 0 R` : '',
      item.kids.length ? `/First ${item.kids[0].id} 0 R /Last ${item.kids[item.kids.length - 1].id} 0 R /Count ${count(item.kids)}` : '',
      `/Dest [${page} 0 R /XYZ null null null]`,
    ].filter(Boolean);
    return [[item.id, `<< ${links.join(' ')} >>`] as [number, string], ...outlineObjects(item.kids, item.id, pageIds, starts)];
  });
}

/** The objects in number order as one file, with its cross-reference table and trailer. */
function assemble(objs: readonly [number, string][], catalog: number, info: number): string {
  let out = '%PDF-1.7\n';
  const offsets: number[] = [];
  for (const [id, body] of [...objs].sort((a, b) => a[0] - b[0])) {
    offsets.push(out.length);
    out += `${id} 0 obj\n${body}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  return `${out}trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
}

/** The book as PDF bytes. */
export function textPdf(book: TextBook): TextPdf {
  const { pages, starts } = layout(book.sections);
  let last = 0;
  const next = () => (last += 1);
  const [catalog, tree, info, regular, bold] = [next(), next(), next(), next(), next()];
  const pageIds = pages.map(() => [next(), next()] as const);
  const hasOutline = book.outline.length > 0;
  const outlineRoot = hasOutline ? next() : 0;
  const items = numberOutline(book.outline, next);

  const objs: [number, string][] = [
    [catalog, `<< /Type /Catalog /Pages ${tree} 0 R${hasOutline ? ` /Outlines ${outlineRoot} 0 R /PageMode /UseOutlines` : ''} >>`],
    [tree, `<< /Type /Pages /Kids [${pageIds.map(([p]) => `${p} 0 R`).join(' ')}] /Count ${pages.length} >>`],
    [info, `<< /Title ${unicodeString(book.title)} /Producer (Maple) >>`],
    [regular, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'],
    [bold, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'],
  ];
  pages.forEach((lines, i) => {
    const [page, content] = pageIds[i];
    const stream = pageStream(lines);
    objs.push([page, `<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Resources << /Font << /F1 ${regular} 0 R /F2 ${bold} 0 R >> >> /Contents ${content} 0 R >>`]);
    objs.push([content, `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`]);
  });
  if (hasOutline) {
    objs.push([outlineRoot, `<< /Type /Outlines /First ${items[0].id} 0 R /Last ${items[items.length - 1].id} 0 R /Count ${count(items)} >>`]);
    objs.push(...outlineObjects(items, outlineRoot, pageIds.map(([p]) => p), starts));
  }

  const out = assemble(objs, catalog, info);
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i += 1) bytes[i] = out.charCodeAt(i);
  return { bytes, pages: pages.length, sectionStarts: starts };
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Bytes as base64, for a data: address. */
export function base64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const [a, b, c] = [bytes[i], bytes[i + 1], bytes[i + 2]];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += ALPHABET[(n >> 18) & 63] + ALPHABET[(n >> 12) & 63];
    out += b === undefined ? '=' : ALPHABET[(n >> 6) & 63];
    out += c === undefined ? '=' : ALPHABET[n & 63];
  }
  return out;
}

/** The book as a data: address the reader opens like any book's link. */
export function pdfDataAddress(bytes: Uint8Array): string {
  return `data:application/pdf;base64,${base64(bytes)}`;
}
