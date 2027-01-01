/**
 * How a library book Maple holds (a PDF) reads in Maple's own reader: where it opens, what each page turn
 * records, how far the page zooms, and the contents its own outline gives.
 */

/** Zoom over the page's fitted width: start, steps and limits. */
export const ZOOM = { start: 1, step: 0.2, min: 0.6, max: 2.4 } as const;

/** The space beside a page wider than the screen. */
const PAGE_SIDE = 16;

/** How wide the book lies: the screen's width while a page fits it, so the page is centred and nothing slides sideways. */
export function contentWidth(screen: number, page: number): number {
  return page <= screen ? screen : page + 2 * PAGE_SIDE;
}

/** Outline entries deeper than this are left out of the contents (units and their chapters). */
const CONTENTS_DEPTH = 2;

/** One entry of the book's contents and the page it opens on. */
export interface ContentsEntry {
  title: string;
  page: number;
  /** 0 for a unit, 1 for a chapter in it. */
  depth: number;
}

/** A PDF outline entry, as pdf.js gives it. */
export interface OutlineNode {
  title: string;
  dest: string | readonly unknown[] | null;
  items: readonly OutlineNode[];
}

/** A page number kept inside the book. */
export function clampPage(page: number, pages: number): number {
  return Math.min(Math.max(1, Math.round(page)), Math.max(1, pages));
}

/** Where the book opens: the learner's last page, or the first. */
export function startPage(lastPosition: number, pages: number): number {
  return clampPage(lastPosition > 0 ? lastPosition : 1, pages);
}

/** What a page turn records: the page, and how far through the book it is (the server keeps the furthest). */
export function readingProgress(page: number, pages: number): { completion: number; position: number } {
  if (pages <= 0) return { completion: 0, position: page };
  return { completion: Math.round((Math.min(page, pages) / pages) * 10000) / 100, position: page };
}

/** The next zoom step in or out, within the limits. */
export function zoomBy(zoom: number, direction: 1 | -1): number {
  const next = Math.round((zoom + direction * ZOOM.step) * 10) / 10;
  return Math.min(ZOOM.max, Math.max(ZOOM.min, next));
}

/**
 * The book's contents from its outline, units and their chapters, each with the page it opens on. Entries
 * with no title or no page they lead to are left out.
 */
export async function contentsFrom(outline: readonly OutlineNode[], pageOf: (dest: OutlineNode['dest']) => Promise<number | null>, depth = 0): Promise<ContentsEntry[]> {
  if (depth >= CONTENTS_DEPTH) return [];
  const out: ContentsEntry[] = [];
  for (const node of outline) {
    const title = node.title.trim();
    const page = title ? await pageOf(node.dest).catch(() => null) : null;
    if (title && page) out.push({ title, page, depth });
    out.push(...(await contentsFrom(node.items, pageOf, depth + 1)));
  }
  return out;
}
