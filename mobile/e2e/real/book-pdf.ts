/**
 * A small textbook as a PDF, for the reader's checks on the real build: each chapter has a few pages of
 * plain text (so the reader can select, search and read it), and the book's outline lists its units and
 * their chapters (so the reader has contents to open). Written by hand, with Helvetica, so nothing is added.
 */

export interface BookUnit {
  title: string;
  chapters: string[];
}

const WIDTH = 595;
const HEIGHT = 842;
const MARGIN = 56;
const LINE = 18;

/** Writing the body text keeps to these words, so a search has known hits. */
const PARAGRAPH = [
  'Plants make their own food by photosynthesis, using light from the sun.',
  'Water rises from the roots through the stem to reach every green leaf.',
  'A fraction names part of a whole, such as one half or three quarters.',
  'Learners compare decimals by lining up the place value of each digit.',
  'The equator divides the earth into the northern and southern halves.',
  'Rivers carry soil downstream and leave it where the water slows.',
];

const escape = (text: string) => text.replace(/[\\()]/g, (c) => `\\${c}`);

/** The text drawn on one page. */
function pageText(heading: string, page: number): string {
  const lines = [`BT /F1 20 Tf ${MARGIN} ${HEIGHT - MARGIN - 20} Td (${escape(heading)}) Tj ET`, `BT /F1 12 Tf ${LINE} TL ${MARGIN} ${HEIGHT - MARGIN - 64} Td`];
  for (let i = 0; i < 24; i++) lines.push(`(${escape(PARAGRAPH[(i + page) % PARAGRAPH.length])}) Tj T*`);
  lines.push('ET', `BT /F1 10 Tf ${WIDTH / 2 - 12} 32 Td (${page}) Tj ET`);
  return lines.join('\n');
}

/** A PDF with `pagesPerChapter` pages for each chapter, and an outline of units and chapters. */
export function bookPdf(title: string, units: readonly BookUnit[], pagesPerChapter = 3): Uint8Array {
  const objects: string[] = [];
  const add = (body: string) => objects.push(body) && objects.length;
  const reserve = () => add('');

  const catalog = reserve();
  const pagesRoot = reserve();
  const outlines = reserve();
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');

  const pages: number[] = [];
  const starts: { unit: number; chapter: number; page: number }[] = [];
  units.forEach((unit, u) =>
    unit.chapters.forEach((chapter, c) => {
      for (let p = 0; p < pagesPerChapter; p++) {
        const number = pages.length + 1;
        const heading = p === 0 ? `${u + 1}.${c + 1} ${chapter}` : `${unit.title}: ${chapter}`;
        const stream = pageText(heading, number);
        const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
        if (p === 0) starts.push({ unit: u, chapter: c, page: number });
        pages.push(add(`<< /Type /Page /Parent ${pagesRoot} 0 R /MediaBox [0 0 ${WIDTH} ${HEIGHT}] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${content} 0 R >>`));
      }
    }),
  );

  const dest = (page: number) => `[${pages[page - 1]} 0 R /XYZ 0 ${HEIGHT} null]`;
  const unitIds = units.map(() => reserve());
  units.forEach((unit, u) => {
    const first = starts.find((s) => s.unit === u)?.page ?? 1;
    const chapterIds = unit.chapters.map(() => reserve());
    chapterIds.forEach((id, c) => {
      const page = starts.find((s) => s.unit === u && s.chapter === c)?.page ?? first;
      const links = [c > 0 ? `/Prev ${chapterIds[c - 1]} 0 R` : '', c + 1 < chapterIds.length ? `/Next ${chapterIds[c + 1]} 0 R` : ''].join(' ');
      objects[id - 1] = `<< /Title (${escape(unit.chapters[c])}) /Parent ${unitIds[u]} 0 R /Dest ${dest(page)} ${links} >>`;
    });
    const links = [u > 0 ? `/Prev ${unitIds[u - 1]} 0 R` : '', u + 1 < unitIds.length ? `/Next ${unitIds[u + 1]} 0 R` : ''].join(' ');
    const children = chapterIds.length ? `/First ${chapterIds[0]} 0 R /Last ${chapterIds[chapterIds.length - 1]} 0 R /Count ${chapterIds.length}` : '';
    objects[unitIds[u] - 1] = `<< /Title (${escape(unit.title)}) /Parent ${outlines} 0 R /Dest ${dest(first)} ${children} ${links} >>`;
  });

  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesRoot} 0 R /Outlines ${outlines} 0 R /PageMode /UseOutlines >>`;
  objects[pagesRoot - 1] = `<< /Type /Pages /Kids [${pages.map((p) => `${p} 0 R`).join(' ')}] /Count ${pages.length} >>`;
  objects[outlines - 1] = `<< /Type /Outlines /First ${unitIds[0]} 0 R /Last ${unitIds[unitIds.length - 1]} 0 R /Count ${unitIds.length} >>`;
  const info = add(`<< /Title (${escape(title)}) >>`);

  let out = '%PDF-1.4\n';
  const offsets = objects.map((body, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}
