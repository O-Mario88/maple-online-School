/**
 * A book Maple holds as one column of pages that scrolls, for code that runs in a browser: the web app's
 * reader (PdfPages.web.tsx) and the phone apps' web view (PdfDom.tsx). Only the pages near the screen are
 * drawn; each has its words laid over it to select (pdf.js's text layer), the learner's highlights, and
 * the words searched for marked. Selecting words offers Highlight in three colours, Note, Define and Read.
 * It reports where the reading line is as the learner scrolls, keeps their place when the zoom changes,
 * and reads aloud with the browser's own voice where it has one.
 */
import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { Maple, Radii, Reader, Space, TypeScale } from '@/constants/maple';

import { canSpeak, describe, drawPage, drawText, openBook, openError, pageText, type PdfDocument } from './pdf-canvas';
import { contentWidth } from './pdf-book';
import { type Appearance, HIGHLIGHT_COLORS, type HighlightColor, type PageHighlight, type PdfPagesProps, type ReaderAction } from './pdf-pages-props';
import { lookupWord, MIN_SEARCH, type PageRect, pageAt, pagesNear, type ReadingSpot, scrollFor, searchPages, selectionBoxes, speechChunks } from './reader-view';

/** A page takes this share of the column's width at 100%, so the book fills 85–95% of the screen once the side panels close. */
export const PAGE_FILL = 0.95;
const GAP = Space.md;
const PAD = Space.lg;
/** The reading line is reported once scrolling has settled this long. */
const POSITION_MS = 250;
const SEARCH_MS = 300;
const SELECT_MS = 200;
/** The API keeps a highlight's words to 1,000 characters. */
const MAX_QUOTE = 1000;
/** Speech goes a sentence or so at a time: some browsers stop a long utterance part way. */
const SPEECH_CHUNK = 220;
/** Search reads this many pages' words at once. */
const TEXT_BATCH = 8;
/** The reading line has moved when it has gone this far down a page. */
const MOVED = 0.01;

const FILTER: Record<Appearance, string> = { light: 'none', sepia: 'sepia(0.45) saturate(1.15)', dark: 'invert(0.9) hue-rotate(180deg)' };
const BLEND: Record<Appearance, CSSProperties['mixBlendMode']> = { light: 'multiply', sepia: 'multiply', dark: 'screen' };

/** pdf.js's text layer rules, for the class Maple gives it; the words are invisible but selectable. */
const TEXT_CSS = `
.maple-text{position:absolute;inset:0;overflow:clip;line-height:1;text-align:initial;-webkit-text-size-adjust:none;text-size-adjust:none;forced-color-adjust:none;transform-origin:0 0;z-index:2;--min-font-size:1;--text-scale-factor:calc(var(--total-scale-factor) * var(--min-font-size));--min-font-size-inv:calc(1 / var(--min-font-size))}
.maple-text span,.maple-text br{color:transparent;position:absolute;white-space:pre;cursor:text;transform-origin:0% 0%;-webkit-user-select:text;user-select:text}
.maple-text>:not(.markedContent),.maple-text .markedContent span:not(.markedContent){--font-height:0;font-size:calc(var(--text-scale-factor) * var(--font-height));--scale-x:1;--rotate:0deg;transform:rotate(var(--rotate)) scaleX(var(--scale-x)) scale(var(--min-font-size-inv))}
.maple-text .markedContent{display:contents}
.maple-text ::selection{background:${Reader.selection};color:transparent}
.maple-text span.maple-hit{background:${Reader.searchHit}}
.maple-text .endOfContent{display:block;position:absolute;inset:100% 0 0;z-index:0;cursor:default;-webkit-user-select:none;user-select:none}
`;

/** The words the learner selected on a page, and where to show what they can do with them. */
interface Selected {
  page: number;
  quote: string;
  rects: PageRect[];
  word: string | null;
  x: number;
  y: number;
}

const same = (a: ReadingSpot | null, b: ReadingSpot): boolean => a !== null && a.page === b.page && Math.abs(a.offset - b.offset) < MOVED;

function say(text: string): Promise<void> {
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.onend = () => resolve();
    u.onerror = () => resolve();
    window.speechSynthesis.speak(u);
  });
}

export function PdfScroll(props: PdfPagesProps) {
  const { url, zoom, appearance, goTo, highlights, search, readAloud, plain = false } = props;
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });
  const scroller = useRef<HTMLDivElement | null>(null);
  const [doc, setDoc] = useState<PdfDocument | null>(null);
  const [aspect, setAspect] = useState(Math.SQRT2);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [near, setNear] = useState<[number, number]>([1, 0]);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [needle, setNeedle] = useState('');
  const texts = useRef<string[]>([]);
  const spot = useRef<ReadingSpot | null>(null);

  const pages = doc?.numPages ?? 0;
  const pageW = Math.max(0, Math.floor(box.width * PAGE_FILL * zoom));
  const pageH = Math.round(pageW * aspect);
  const tops = useMemo(() => Array.from({ length: pages }, (_, i) => PAD + i * (pageH + GAP)), [pages, pageH]);
  const contentW = contentWidth(box.width, pageW);
  const contentH = pages > 0 ? 2 * PAD + pages * pageH + (pages - 1) * GAP : 0;
  const geometry = useRef({ tops, pageH });
  useEffect(() => {
    geometry.current = { tops, pageH };
  }, [tops, pageH]);

  // Open the book once per link.
  useEffect(() => {
    let live = true;
    let opened: PdfDocument | null = null;
    texts.current = [];
    openBook(url)
      .then(async (d) => {
        opened = d;
        const loaded = await describe(d);
        if (!live) return;
        setAspect(loaded.aspect > 0 ? loaded.aspect : Math.SQRT2);
        setDoc(d);
        latest.current.onLoad(loaded);
      })
      .catch((e: unknown) => {
        if (live) latest.current.onError(openError(e));
      });
    return () => {
      live = false;
      void opened?.loadingTask.destroy();
    };
  }, [url]);

  // The column's size, as the window or the side panels change it.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return undefined;
    const measure = () => setBox((b) => (b.width === el.clientWidth && b.height === el.clientHeight ? b : { width: el.clientWidth, height: el.clientHeight }));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // As the learner scrolls: which pages to draw, and (once it settles) where the reading line is.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return undefined;
    let frame = 0;
    let settle: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      frame = 0;
      const { tops: t, pageH: h } = geometry.current;
      if (t.length === 0 || h <= 0) return;
      const now = pageAt(t, h, el.scrollTop, el.clientHeight);
      const [first, last] = pagesNear(t, h, el.scrollTop, el.clientHeight);
      setNear((n) => (n[0] === first && n[1] === last ? n : [first, last]));
      if (same(spot.current, now)) return;
      spot.current = now;
      clearTimeout(settle);
      settle = setTimeout(() => latest.current.onPosition(now), POSITION_MS);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    update();
    return () => {
      el.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
      clearTimeout(settle);
    };
  }, [tops, pageH]);

  // A new zoom or column width keeps the learner's place, and keeps the pages centred.
  const lastHeight = useRef(0);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || pageH <= 0) return;
    if (lastHeight.current > 0 && lastHeight.current !== pageH && spot.current) {
      el.scrollTop = scrollFor(tops, pageH, spot.current, el.clientHeight);
      el.scrollLeft = Math.max(0, (contentW - el.clientWidth) / 2);
    }
    lastHeight.current = pageH;
  }, [tops, pageH, contentW]);

  // Go to a place the reader asked for: where the learner left off, a contents entry, a note or a search hit.
  const applied = useRef(0);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!goTo || !el || pageH <= 0 || tops.length === 0 || goTo.seq === applied.current) return;
    applied.current = goTo.seq;
    el.scrollTop = scrollFor(tops, pageH, goTo, el.clientHeight);
  }, [goTo, tops, pageH]);

  // The words selected on a page, read once the learner has finished selecting.
  useEffect(() => {
    if (plain) return undefined;
    let wait: ReturnType<typeof setTimeout> | undefined;
    const read = () => {
      const el = scroller.current;
      const sel = window.getSelection();
      if (!el || !sel || sel.isCollapsed || sel.rangeCount === 0) return setSelected(null);
      const range = sel.getRangeAt(0);
      const start = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement;
      const pageEl = start?.closest<HTMLElement>('[data-page]');
      const quote = sel.toString().replace(/\s+/g, ' ').trim();
      if (!pageEl || !el.contains(pageEl) || !quote) return setSelected(null);
      const rects = selectionBoxes(Array.from(range.getClientRects()), pageEl.getBoundingClientRect());
      if (rects.length === 0) return setSelected(null);
      const end = range.getBoundingClientRect();
      const host = el.getBoundingClientRect();
      setSelected({
        page: Number(pageEl.dataset.page),
        quote: quote.slice(0, MAX_QUOTE),
        rects,
        word: lookupWord(quote),
        x: end.left + end.width / 2 - host.left + el.scrollLeft,
        y: end.bottom - host.top + el.scrollTop + Space.xs,
      });
    };
    const onChange = () => {
      clearTimeout(wait);
      wait = setTimeout(read, SELECT_MS);
    };
    document.addEventListener('selectionchange', onChange);
    return () => {
      document.removeEventListener('selectionchange', onChange);
      clearTimeout(wait);
    };
  }, [plain]);

  /** A page's words, read once and kept for search and reading aloud. */
  const textOf = async (d: PdfDocument, page: number): Promise<string> => {
    texts.current[page - 1] ??= await pageText(d, page).catch(() => '');
    return texts.current[page - 1];
  };

  // Search the whole book once the learner stops typing.
  useEffect(() => {
    const q = search.trim().toLowerCase();
    let live = true;
    const wait = setTimeout(async () => {
      if (!doc || q.length < MIN_SEARCH) {
        setNeedle('');
        latest.current.onSearch([]);
        return;
      }
      for (let p = 1; p <= doc.numPages && live; p += TEXT_BATCH) {
        const batch = Array.from({ length: Math.min(TEXT_BATCH, doc.numPages - p + 1) }, (_, i) => textOf(doc, p + i));
        await Promise.all(batch);
      }
      if (!live) return;
      setNeedle(q);
      latest.current.onSearch(searchPages(texts.current, q));
    }, SEARCH_MS);
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [search, doc]);

  // Read aloud from the reading line's page to the end of the book, scrolling along.
  useEffect(() => {
    if (!readAloud || !doc || !canSpeak()) return undefined;
    let live = true;
    const run = async () => {
      for (let page = spot.current?.page ?? 1; live && page <= doc.numPages; page += 1) {
        const el = scroller.current;
        const { tops: t, pageH: h } = geometry.current;
        if (el && spot.current?.page !== page) el.scrollTop = scrollFor(t, h, { page, offset: 0 }, el.clientHeight);
        for (const chunk of speechChunks(await textOf(doc, page), SPEECH_CHUNK)) {
          if (!live) return;
          await say(chunk);
        }
      }
      if (live) latest.current.onReadAloudEnd();
    };
    void run();
    return () => {
      live = false;
      window.speechSynthesis.cancel();
    };
  }, [readAloud, doc]);

  const act = (action: ReaderAction) => {
    latest.current.onAction(action);
    window.getSelection()?.removeAllRanges();
    setSelected(null);
  };
  const readSelected = (quote: string) => {
    window.speechSynthesis.cancel();
    speechChunks(quote, SPEECH_CHUNK).forEach((chunk) => void say(chunk));
    setSelected(null);
  };

  const byPage = useMemo(() => {
    const map = new Map<number, PageHighlight[]>();
    highlights.forEach((h) => map.set(h.page, [...(map.get(h.page) ?? []), h]));
    return map;
  }, [highlights]);

  return (
    <div ref={scroller} tabIndex={0} aria-label={plain ? 'Pages' : 'Book pages'} style={{ ...frame, backgroundColor: Reader.desk[appearance] }}>
      <style>{TEXT_CSS}</style>
      <div style={{ position: 'relative', width: contentW, height: contentH }}>
        {doc && pageW > 0
          ? tops.map((top, i) => (
              <Page
                key={i + 1}
                doc={doc}
                n={i + 1}
                top={top}
                left={(contentW - pageW) / 2}
                width={pageW}
                height={pageH}
                active={i + 1 >= near[0] && i + 1 <= near[1]}
                marks={byPage.get(i + 1) ?? []}
                needle={needle}
                appearance={appearance}
              />
            ))
          : null}
        {selected ? <SelectionMenu at={selected} width={contentW} speech={canSpeak()} onAct={act} onRead={readSelected} /> : null}
      </div>
    </div>
  );
}

interface PageProps {
  doc: PdfDocument;
  n: number;
  top: number;
  left: number;
  width: number;
  height: number;
  /** Near the screen: drawn, with its words laid over it. A page far away gives its memory back. */
  active: boolean;
  marks: readonly PageHighlight[];
  needle: string;
  appearance: Appearance;
}

function Page({ doc, n, top, left, width, height, active, marks, needle, appearance }: PageProps) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const text = useRef<HTMLDivElement | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const c = canvas.current;
    const t = text.current;
    if (!active || !c || !t || width <= 0) return undefined;
    const stopDrawing = drawPage(doc, n, c, width, 1);
    const stopText = drawText(doc, n, t, width, () => setReady(true));
    return () => {
      stopDrawing();
      stopText();
      c.width = 0;
      c.height = 0;
      t.replaceChildren();
      setReady(false);
    };
  }, [active, doc, n, width]);

  useEffect(() => {
    if (!ready || !text.current) return;
    text.current.querySelectorAll('span').forEach((s) => s.classList.toggle('maple-hit', needle !== '' && (s.textContent ?? '').toLowerCase().includes(needle)));
  }, [needle, ready]);

  return (
    <div data-page={n} role="group" aria-label={`Page ${n}`} style={{ ...sheet, top, left, width, height, backgroundColor: Reader.paper[appearance] }}>
      <canvas ref={canvas} aria-hidden style={{ display: 'block', width, height, filter: FILTER[appearance] }} />
      <div style={markLayer}>
        {marks.flatMap((m) =>
          m.rects.map(([x, y, w, h], i) => (
            <div key={`${m.id}-${i}`} style={{ position: 'absolute', left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%`, backgroundColor: Reader.highlight[m.color], mixBlendMode: BLEND[appearance] }} />
          )),
        )}
      </div>
      <div ref={text} className="maple-text" />
    </div>
  );
}

const COLOR_NAME: Record<HighlightColor, string> = { yellow: 'Yellow', green: 'Green', blue: 'Blue' };
/** The menu keeps this far from the column's edges. */
const MENU_EDGE = 140;

interface SelectionMenuProps {
  at: Selected;
  width: number;
  speech: boolean;
  onAct: (action: ReaderAction) => void;
  onRead: (quote: string) => void;
}

/** Highlight in a colour, Note, Define (one word) and Read (where the browser speaks), under the selection. */
function SelectionMenu({ at, width, speech, onAct, onRead }: SelectionMenuProps) {
  const left = Math.min(Math.max(at.x, MENU_EDGE), Math.max(MENU_EDGE, width - MENU_EDGE));
  const word = at.word;
  return (
    // Pressing the menu mustn't clear the selection it acts on.
    <div role="toolbar" aria-label="Selected words" style={{ ...menu, top: at.y, left }} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}>
      {HIGHLIGHT_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          aria-label={`Highlight in ${COLOR_NAME[color]}`}
          title={`Highlight in ${COLOR_NAME[color]}`}
          style={{ ...swatch, backgroundColor: Reader.swatch[color] }}
          onClick={() => onAct({ kind: 'highlight', page: at.page, quote: at.quote, rects: at.rects, color })}
        />
      ))}
      <span style={rule} />
      <button type="button" style={action} onClick={() => onAct({ kind: 'note', page: at.page, quote: at.quote })}>
        Note
      </button>
      {word ? (
        <button type="button" style={action} onClick={() => onAct({ kind: 'define', word })}>
          Define
        </button>
      ) : null}
      {speech ? (
        <button type="button" style={action} onClick={() => onRead(at.quote)}>
          Read
        </button>
      ) : null}
    </div>
  );
}

const frame: CSSProperties = { position: 'absolute', inset: 0, overflow: 'auto', outline: 'none', WebkitOverflowScrolling: 'touch' } as CSSProperties;
const sheet: CSSProperties = { position: 'absolute', overflow: 'hidden', boxShadow: `0 1px 4px ${Reader.pageShadow}` };
const markLayer: CSSProperties = { position: 'absolute', inset: 0, zIndex: 1, pointerEvents: 'none' };
const menu: CSSProperties = {
  position: 'absolute',
  zIndex: 5,
  transform: 'translateX(-50%)',
  // Its own width, not what is left of the page beside it, so its buttons never squeeze together.
  width: 'max-content',
  display: 'flex',
  alignItems: 'center',
  gap: Space.xxs,
  padding: Space.xxs + 2,
  borderRadius: Radii.card,
  border: `1px solid ${Maple.border}`,
  backgroundColor: Maple.surface,
  boxShadow: `0 6px 20px ${Reader.pageShadow}`,
  fontFamily: 'Inter, system-ui, sans-serif',
  userSelect: 'none',
  WebkitUserSelect: 'none',
};
// Positioned, so the app's click-area layer (global.css, button::after) stays on its own button.
const swatch: CSSProperties = { position: 'relative', flexShrink: 0, width: 26, height: 26, margin: 2, borderRadius: Radii.control, border: `2px solid ${Maple.surface}`, outline: `1px solid ${Maple.border}`, cursor: 'pointer' };
const rule: CSSProperties = { width: 1, height: 22, margin: `0 ${Space.xxs}px`, backgroundColor: Maple.border };
const action: CSSProperties = {
  fontSize: TypeScale.button.fontSize,
  // In CSS a bare number is a multiple of the font size, so the token's line height goes in as pixels.
  lineHeight: `${TypeScale.button.lineHeight}px`,
  position: 'relative',
  flexShrink: 0,
  fontWeight: 600,
  padding: `${Space.xs - 2}px ${Space.sm - 2}px`,
  border: 'none',
  borderRadius: Radii.control,
  backgroundColor: 'transparent',
  color: Maple.blueText,
  cursor: 'pointer',
};
