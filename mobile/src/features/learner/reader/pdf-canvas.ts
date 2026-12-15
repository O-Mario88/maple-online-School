/**
 * Drawing a book Maple holds with pdf.js, for code that runs in a browser: the web app's reader
 * (PdfPages.web.tsx) and the phone apps' web view (PdfDom.tsx). The file is fetched once by its signed link
 * and kept in memory only; pdf.js runs on the page (its worker code loaded alongside), so no separate worker
 * file has to be served. Scripts inside a PDF never run. It is pdf.js's legacy build, which brings its own
 * stand-ins for newer JavaScript: the modern build needs features that Android's web view and older
 * browsers lack (Map.getOrInsertComputed, Math.sumPrecise), and there no book would open.
 * Each page is drawn as a canvas with pdf.js's text layer over it: invisible words in the same places, so
 * the learner can select words to highlight, note or look up, and a search can mark where they are.
 */
import { contentsFrom, type OutlineNode } from './pdf-book';
import type { PdfLoaded } from './pdf-pages-props';

type PdfJs = typeof import('pdfjs-dist/legacy/build/pdf.mjs');
export type PdfDocument = Awaited<ReturnType<PdfJs['getDocument']>['promise']>;

/** The message shown when a book can't be opened for a reason the learner can't fix. */
export const OPEN_FAILED = 'We couldn’t open this book.';
const EXPIRED = 'This book’s link has expired. Open it again from the library.';
const FORBIDDEN = 403;

let pdfjs: Promise<PdfJs> | null = null;

/** pdf.js, loaded the first time a book opens, with its worker code on this page. */
function loadPdfJs(): Promise<PdfJs> {
  pdfjs ??= Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.mjs')]).then(([lib, worker]) => {
    (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = worker;
    return lib;
  });
  return pdfjs;
}

/** The book at a signed link, or an error whose message can be shown. */
export async function openBook(url: string): Promise<PdfDocument> {
  const res = await fetch(url).catch(() => null);
  if (!res?.ok) throw new Error(res?.status === FORBIDDEN ? EXPIRED : OPEN_FAILED);
  const data = new Uint8Array(await res.arrayBuffer());
  const lib = await loadPdfJs();
  return lib.getDocument({ data, enableXfa: false }).promise;
}

/** What to say when opening failed: the reason when it is one the learner can act on. */
export function openError(e: unknown): string {
  return e instanceof Error && e.message === EXPIRED ? EXPIRED : OPEN_FAILED;
}

/** The page an outline entry leads to (1-based), or null. */
async function pageOf(doc: PdfDocument, dest: OutlineNode['dest']): Promise<number | null> {
  const target = typeof dest === 'string' ? await doc.getDestination(dest) : dest;
  const ref = target?.[0];
  if (ref == null) return null;
  if (typeof ref === 'number') return ref + 1;
  return (await doc.getPageIndex(ref as Parameters<PdfDocument['getPageIndex']>[0])) + 1;
}

/** Whether this browser reads aloud (the Web Speech API). */
export function canSpeak(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

/** The book's pages, contents and page shape, and whether it can be read aloud here. */
export async function describe(doc: PdfDocument): Promise<PdfLoaded> {
  const outline = ((await doc.getOutline().catch(() => null)) ?? []) as OutlineNode[];
  const contents = await contentsFrom(outline, (dest) => pageOf(doc, dest));
  const first = (await doc.getPage(1)).getViewport({ scale: 1 });
  return { pages: doc.numPages, contents, aspect: first.height / first.width, speech: canSpeak() };
}

/** A page's words as plain text, in reading order, or empty when it has none (a scanned page). */
export async function pageText(doc: PdfDocument, page: number): Promise<string> {
  const content = await (await doc.getPage(page)).getTextContent();
  return content.items
    .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : ''))
    .join('')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

/** The most device pixels drawn for each CSS pixel: sharper costs memory on a phone. */
const MAX_DPR = 2;

/**
 * Draws one page into the canvas, fitted to the given width and zoomed, sharp on high-density screens.
 * Returns a function that stops a drawing still under way.
 */
export function drawPage(doc: PdfDocument, page: number, target: HTMLCanvasElement, width: number, zoom: number): () => void {
  let live = true;
  let task: { cancel: () => void; promise: Promise<void> } | null = null;
  void doc.getPage(page).then((p) => {
    if (!live) return;
    const fit = (width / p.getViewport({ scale: 1 }).width) * zoom;
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    const viewport = p.getViewport({ scale: fit * dpr });
    target.width = Math.floor(viewport.width);
    target.height = Math.floor(viewport.height);
    target.style.width = `${Math.floor(viewport.width / dpr)}px`;
    target.style.height = `${Math.floor(viewport.height / dpr)}px`;
    task = p.render({ canvas: target, viewport });
    task.promise.catch(() => undefined);
  });
  return () => {
    live = false;
    task?.cancel();
  };
}

/**
 * Lays a page's words over its drawing as invisible text the learner can select (pdf.js's text layer),
 * fitted to the given width. Calls onReady once the words are in place; returns a function that stops it.
 */
export function drawText(doc: PdfDocument, page: number, target: HTMLDivElement, width: number, onReady: () => void): () => void {
  let live = true;
  let layer: { cancel: () => void } | null = null;
  void Promise.all([doc.getPage(page), loadPdfJs()]).then(async ([p, lib]) => {
    if (!live) return;
    const fit = width / p.getViewport({ scale: 1 }).width;
    target.replaceChildren();
    target.style.setProperty('--total-scale-factor', String(fit));
    target.style.setProperty('--scale-round-x', '1px');
    target.style.setProperty('--scale-round-y', '1px');
    const text = new lib.TextLayer({ textContentSource: p.streamTextContent(), container: target, viewport: p.getViewport({ scale: fit }) });
    layer = text;
    await text.render().catch(() => undefined);
    if (live) onReady();
  });
  return () => {
    live = false;
    layer?.cancel();
  };
}
