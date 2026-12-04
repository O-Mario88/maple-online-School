/**
 * Drawing a book Maple holds with pdf.js, for code that runs in a browser: the web app's reader
 * (PdfPages.web.tsx) and the phone apps' web view (PdfDom.tsx). The file is fetched once by its signed link
 * and kept in memory only; pdf.js runs on the page (its worker code loaded alongside), so no separate worker
 * file has to be served. Scripts inside a PDF never run. It is pdf.js's legacy build, which brings its own
 * stand-ins for newer JavaScript: the modern build needs features that Android's web view and older
 * browsers lack (Map.getOrInsertComputed, Math.sumPrecise), and there no book would open.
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

/** The book's pages, contents and page shape. */
export async function describe(doc: PdfDocument): Promise<PdfLoaded> {
  const outline = ((await doc.getOutline().catch(() => null)) ?? []) as OutlineNode[];
  const contents = await contentsFrom(outline, (dest) => pageOf(doc, dest));
  const first = (await doc.getPage(1)).getViewport({ scale: 1 });
  return { pages: doc.numPages, contents, aspect: first.height / first.width };
}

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
    const dpr = window.devicePixelRatio || 1;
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
