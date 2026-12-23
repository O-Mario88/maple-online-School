/**
 * A designed page that is laid out at one width and drawn scaled to its room (Maple Command, the teacher's studio
 * pages) tells its parts the scale here, so a title can be written at the size that comes out as the Accounting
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

/** The scale the page around a component is drawn at. */
export const PageScale = createContext(1);

/**
 * The written sizes of a page's title and its line, so they are Accounting's 32 and 15.5 on screen whatever scale the
 * page is drawn at.
 */
export function useTitleType(): { title: TextStyle; line: TextStyle } {
  const t = titleType(useContext(PageScale));
  return { title: { fontSize: t.fontSize, letterSpacing: t.letterSpacing }, line: { fontSize: t.lineSize } };
}
