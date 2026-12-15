import { base64, textPdf, type TextBook } from './text-pdf';

/** The PDF as text: every byte is one character (Latin-1), as the writer lays it out. */
const asText = (bytes: Uint8Array) => String.fromCharCode(...bytes);

/** Each object's body by its number. */
function objects(pdf: string): Map<number, string> {
  const out = new Map<number, string>();
  for (const m of pdf.matchAll(/(\d+) 0 obj\n([\s\S]*?)\nendobj/g)) out.set(Number(m[1]), m[2]);
  return out;
}

/** The page objects in reading order, from the page tree's kids. */
function pageRefs(pdf: string): number[] {
  const kids = /\/Type \/Pages \/Kids \[([^\]]*)\]/.exec(pdf)?.[1] ?? '';
  return [...kids.matchAll(/(\d+) 0 R/g)].map((m) => Number(m[1]));
}

/** The text a page draws, joined line by line. */
function pageText(objs: Map<number, string>, page: number): string {
  const content = Number(/\/Contents (\d+) 0 R/.exec(objs.get(page) ?? '')?.[1]);
  const stream = objs.get(content) ?? '';
  return [...stream.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map((m) => m[1]).join('\n');
}

const book: TextBook = {
  title: 'Our Environment',
  sections: [
    { paragraphs: [{ text: 'Our Environment', style: 'title' }, { text: 'Social Studies · Primary 6', style: 'meta' }] },
    { paragraphs: [{ text: 'Chapter 1: Understanding Our Environment', style: 'title' }, { text: 'The environment is everything around us (living and non-living).', style: 'body' }] },
    { paragraphs: [{ text: 'Chapter 2: Natural Resources', style: 'title' }, { text: 'Natural resources are things from nature that people use’.', style: 'body' }] },
  ],
  outline: [{ title: 'Unit 1: Our Environment', section: 1, children: [{ title: 'Chapter 1: Understanding Our Environment', section: 1 }, { title: 'Chapter 2: Natural Resources', section: 2 }] }],
};

describe('a text-only PDF', () => {
  const { bytes, pages, sectionStarts } = textPdf(book);
  const pdf = asText(bytes);
  const objs = objects(pdf);

  it('is a PDF whose cross-reference table finds every object where it starts', () => {
    expect(pdf.startsWith('%PDF-1.7\n')).toBe(true);
    expect(pdf.trimEnd().endsWith('%%EOF')).toBe(true);
    const xrefAt = Number(/startxref\n(\d+)/.exec(pdf)?.[1]);
    expect(pdf.slice(xrefAt, xrefAt + 4)).toBe('xref');
    const entries = [...pdf.slice(xrefAt).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    expect(entries).toHaveLength(objs.size);
    entries.forEach((offset, i) => expect(pdf.slice(offset).startsWith(`${i + 1} 0 obj`)).toBe(true));
  });

  it('starts each section on a new page and draws its words', () => {
    expect(pages).toBe(3);
    expect(sectionStarts).toEqual([1, 2, 3]);
    const refs = pageRefs(pdf);
    expect(refs).toHaveLength(3);
    expect(pageText(objs, refs[0])).toContain('Our Environment');
    expect(pageText(objs, refs[0])).toContain('Social Studies \\267 Primary 6');
    expect(pageText(objs, refs[1])).toContain('\\(living and non-living\\)');
    expect(pageText(objs, refs[2])).toContain('people use\\222.');
  });

  it('carries the outline as units and their chapters, each opening its section’s first page', () => {
    const refs = pageRefs(pdf);
    const items = [...objs.values()].filter((o) => o.includes('/Title <FEFF') && o.includes('/Dest'));
    const titled = items.map((o) => ({
      title: decodeTitle(/\/Title <FEFF([0-9A-F]*)>/.exec(o)?.[1] ?? ''),
      page: refs.indexOf(Number(/\/Dest \[(\d+) 0 R/.exec(o)?.[1])) + 1,
    }));
    expect(titled).toEqual([
      { title: 'Unit 1: Our Environment', page: 2 },
      { title: 'Chapter 1: Understanding Our Environment', page: 2 },
      { title: 'Chapter 2: Natural Resources', page: 3 },
    ]);
    expect(pdf).toContain('/PageMode /UseOutlines');
  });

  it('runs a long section onto more pages, so later sections start further on', () => {
    const long = 'Plant trees, save water and keep wetlands safe so that the resources last for everyone. '.repeat(80);
    const out = textPdf({ title: 'Long', sections: [{ paragraphs: [{ text: long, style: 'body' }] }, { paragraphs: [{ text: 'Next', style: 'title' }] }], outline: [] });
    expect(out.pages).toBeGreaterThan(2);
    expect(out.sectionStarts).toEqual([1, out.pages]);
    expect(asText(out.bytes)).not.toContain('/Outlines');
  });
});

describe('base64', () => {
  it('encodes bytes as the browser’s btoa would', () => {
    expect(base64(new Uint8Array([]))).toBe('');
    expect(base64(new Uint8Array([77]))).toBe('TQ==');
    expect(base64(new Uint8Array([77, 97]))).toBe('TWE=');
    expect(base64(new TextEncoder().encode('%PDF-1.7'))).toBe('JVBERi0xLjc=');
  });
});

function decodeTitle(hex: string): string {
  let out = '';
  for (let i = 0; i < hex.length; i += 4) out += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16));
  return out;
}
