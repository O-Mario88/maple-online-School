/** The space between a button and the small menu it opens. */
export const MENU_GAP = 4;
/** The least space kept between a menu and the edge of the screen. */
export const MENU_EDGE = 8;

/** How far down the screen a small menu starts: under its button, or above it when it would run off the bottom. */
export function menuTop(button: { y: number; h: number }, height: number, screenHeight: number): number {
  const below = button.y + button.h + MENU_GAP;
  if (below + height <= screenHeight) return below;
  return Math.max(MENU_EDGE, button.y - height - MENU_GAP);
}
