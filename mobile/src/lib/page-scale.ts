/**
 * A designed page that is laid out at one width and drawn scaled to its room (Maple Command, the teacher's studio
 * pages, the learner's designed pages) tells its parts the scale here, so a title can be written at the size that comes out as the Accounting
 * page's 32 on screen whatever the scale.
 */
import { createContext, useContext } from 'react';
import type { TextStyle } from 'react-native';

/** Accounting's page title and the line under it, as drawn. */
export const STANDARD_TITLE = { size: 32, spacing: -0.6, line: 15.5 } as const;

/** The title's written sizes on a page drawn at `scale`, so it is 32 on screen whatever the page's scale. */
export function titleType(scale: number): { fontSize: number; letterSpacing: number; lineSize: number } {
  const k = scale > 0 ? scale : 1;
  return { fontSize: STANDARD_TITLE.size / k, letterSpacing: STANDARD_TITLE.spacing / k, lineSize: STANDARD_TITLE.line / k };
}

/** Accounting's page title as drawn: on a laptop, and on a phone. */
const PAGE_TITLE_LAPTOP = { size: 32, line: 40, spacing: -0.6 } as const;
const PAGE_TITLE_PHONE = { size: 27, line: 34, spacing: -0.5 } as const;

/**
 * A page title's written type on a page drawn at `scale`: Accounting's 32 on a laptop and 27 on a phone on screen,
 * bold, whatever the page's scale. It has no colour; the page gives it one.
 */
export function pageTitleType(laptop: boolean, scale: number): TextStyle {
  const k = scale > 0 ? scale : 1;
  const t = laptop ? PAGE_TITLE_LAPTOP : PAGE_TITLE_PHONE;
  return { fontSize: t.size / k, lineHeight: t.line / k, letterSpacing: t.spacing / k, fontWeight: '800' };
}

/** The scale the page around a component is drawn at. `RefScale` sets it for everything it draws. */
export const PageScale = createContext(1);

/**
 * The written sizes of a page's title and its line, so they are Accounting's 32 and 15.5 on screen whatever scale the
 * page is drawn at.
 */
export function useTitleType(): { title: TextStyle; line: TextStyle } {
  const t = titleType(useContext(PageScale));
  return { title: { fontSize: t.fontSize, letterSpacing: t.letterSpacing }, line: { fontSize: t.lineSize } };
}
