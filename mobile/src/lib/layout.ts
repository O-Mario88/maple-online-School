/** Small layout helpers shared by the UI components. */

/** Up to two initials for an avatar. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : '';
  return (first + last).toUpperCase();
}

/** How many equal columns at least `min` wide fit in `width`. */
export function gridColumns(width: number, min: number, gap: number, count: number): number {
  if (width <= 0) return 1;
  const fit = Math.max(1, Math.floor((width + gap) / (min + gap)));
  return Math.min(fit, Math.max(1, count));
}

/**
 * The space either side of a page's content, inside the page width: the school Accounting page's 26,
 * the design standard for every page (Edwin, 23 Dec 2026).
 */
export const PAGE_GUTTER = 26;

/** How far a page's content starts below the top bar on a wide screen, as on the Accounting page. */
export const PAGE_TOP = 22;

/**
 * How far the phone's text size enlarges the bottom bar's labels. As in the phones' own bars, they stop where five
 * labels still fit side by side; past it some shrank to fit and others didn't.
 */
export const BAR_TEXT_MAX = 1.2;

/** The space either side of a page's content on a phone, as on the Accounting page. */
export const PAGE_GUTTER_PHONE = 18;

/**
 * The widest a page gets on the web: 1400px of content and the gutter on each side, centred
 * (the subject page's layout). Wider screens show the page background either side.
 */
export const PAGE_MAX_WIDTH = 1400 + PAGE_GUTTER * 2;

/** The width a page draws at, given the space beside the menu. */
export function pageWidth(available: number): number {
  return Math.min(available, PAGE_MAX_WIDTH);
}

/** The widest a page's content gets: the learner top bar's row, so content lines up with the bar. */
export const PAGE_CONTENT_MAX_WIDTH = PAGE_MAX_WIDTH - PAGE_GUTTER * 2;

/** The width of a page's content on the web: the page width less the gutter each side, like the top bar's row. */
export function pageContentWidth(available: number): number {
  return Math.max(0, pageWidth(available) - PAGE_GUTTER * 2);
}

/** A reference design's own side margins, in its pixels. */
export interface RefTrim {
  left: number;
  right: number;
}

/**
 * How a reference design of `refWidth` is scaled and shifted to fill `width`, with its own side margins
 * trimmed off, so its content lines up with the top bar rather than sitting inside the reference's margins.
 */
export function refFit(width: number, refWidth: number, trim: RefTrim = { left: 0, right: 0 }): { scale: number; shift: number } {
  const scale = width / (refWidth - trim.left - trim.right);
  return { scale, shift: trim.left === 0 ? 0 : -trim.left * scale };
}

/**
 * Below this width (a 320px or small Android phone) a full header doesn't fit, so headers show
 * the logo's mark without the name, and rows let their labels wrap.
 */
export const NARROW_PHONE_WIDTH = 360;

/** True on a phone too narrow for the full logo beside the header's buttons. */
export function isNarrowPhone(width: number): boolean {
  return width < NARROW_PHONE_WIDTH;
}
