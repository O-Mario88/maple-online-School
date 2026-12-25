/**
 * A page's heading and the shell it reads its size from. They sit apart from `screen.tsx` so a public page that
 * writes only a heading doesn't load the whole page frame with it (`npm run check:bundle`).
 */
import { type ReactNode, useContext } from 'react';
import { type StyleProp, Text, type TextStyle } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { Breakpoints } from '@/constants/theme';
import { createAppContext } from '@/lib/dev-context';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { PageScale, pageTitleType } from '@/lib/page-scale';

export interface ShellState {
  /** True inside the signed-in app shell (sidebar or tab bar). */
  inShell: boolean;
  /** True when the sidebar is showing. */
  wide: boolean;
  /** Width left for the page beside the sidebar; unset means the whole window. */
  contentWidth?: number;
}

export const ShellContext = createAppContext<ShellState>('SHELL', { inShell: false, wide: false });

export function useShell(): ShellState {
  return useContext(ShellContext);
}

/**
 * Whether a page draws the standard's laptop sizes. A page outside the app shell has no sidebar to tell it which,
 * so it follows the window.
 */
export function useLaptopPage(): boolean {
  const { wide, inShell } = useShell();
  const { width } = useWindowDimensions();
  return inShell ? wide : width >= Breakpoints.wide;
}

/**
 * The Accounting page's title for a page that writes its own heading: 32 on a laptop and 27 on a phone on screen,
 * bold, whatever scale the page is drawn at (a page inside `RefScale` is laid out at one width and scaled). Put it
 * last in the title's style; it has no colour.
 */
export function usePageTitle(): TextStyle {
  return pageTitleType(useLaptopPage(), useContext(PageScale));
}

/**
 * A page's heading (its h1) in the Accounting page's title type. It reads the page's scale where it is drawn, so a
 * page that wraps itself in a scaled frame writes its title with this instead of `usePageTitle()`.
 */
export function PageTitle({ style, lines, children }: { style?: StyleProp<TextStyle>; lines?: number; children: ReactNode }) {
  const type = usePageTitle();
  return (
    <Text style={[style, type]} numberOfLines={lines} {...PAGE_TITLE}>
      {children}
    </Text>
  );
}
