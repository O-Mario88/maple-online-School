/**
 * Maple Command's pages are written with a 28 title; the Accounting page, the standard for every page, has a 32. A
 * Command page is laid out narrower than its room and drawn larger by this much, so its title, text, cards and
 * controls all come up to Accounting's sizes together and its columns keep their proportions.
 */
export const CMD_PAGE_SCALE = 32 / 28;

/**
 * The narrowest a Command page is laid out: a laptop's room beside the sidebar (1536 less the 232 sidebar and the two
 * 26 gutters). Its pages hold wide tables beside a rail of cards and three panels to a row, which do not fit in less,
 * so on a laptop a page is drawn at its written sizes and on a wider screen it grows to Accounting's.
 */
export const COMMAND_MIN_LAYOUT = 1252;

/** The width a Command page is laid out at and the scale it is drawn at to fill `room`. */
export function commandFit(room: number, minLayout = COMMAND_MIN_LAYOUT): { layout: number; scale: number } {
  if (room <= 0) return { layout: 0, scale: 1 };
  const layout = Math.max(room / CMD_PAGE_SCALE, minLayout);
  return { layout, scale: room / layout };
}

export { STANDARD_TITLE, titleType } from '@/lib/page-scale';
