/**
 * How many of the public top bar's section links fit beside the logo and the buttons. The bar measures its
 * links and its free room; the links that don't fit move into a "More" menu, so they never run into the buttons.
 */

/** The links' sum with the gaps between them. */
function rowWidth(widths: readonly number[], gap: number): number {
  return widths.reduce((sum, w) => sum + w, 0) + gap * Math.max(widths.length - 1, 0);
}

/**
 * The number of links to show, in order, given each link's width, the room for them, the gap between
 * links and the More button's width. Until everything is measured every link shows (the bar clips them).
 */
export function fitLinks(widths: readonly (number | undefined)[], room: number | null, gap: number, moreWidth: number): number {
  if (room === null || widths.some((w) => w === undefined)) return widths.length;
  const known = widths as readonly number[];
  if (rowWidth(known, gap) <= room) return known.length;
  const forLinks = room - gap - moreWidth;
  let shown = 0;
  while (shown < known.length && rowWidth(known.slice(0, shown + 1), gap) <= forLinks) shown += 1;
  return shown;
}
