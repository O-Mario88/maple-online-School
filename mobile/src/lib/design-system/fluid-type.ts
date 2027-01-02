import { scaledLineHeight } from '@/lib/line-height';
import { useWindowDimensions } from '@/lib/window-size';

import { Breakpoints } from '@/constants/theme';

/**
 * Text that follows the size of the screen (Edwin, 15 Dec 2026): phones and tablets scale the type scale by
 * their width against the 390-point phone the designs are drawn at, within a floor and a cap so text stays
 * readable and layouts hold. Desktops keep the sizes as designed.
 */
export const FLUID_TYPE = { designWidth: 390, min: 0.9, max: 1.12 } as const;

export function fluidScale(width: number): number {
  if (width >= Breakpoints.wide) return 1;
  const scale = Math.min(Math.max(width / FLUID_TYPE.designWidth, FLUID_TYPE.min), FLUID_TYPE.max);
  return Math.round(scale * 100) / 100;
}

/** The style with its font size and line height scaled; everything else as it was. */
export function fluidStyle<T extends { fontSize?: number; lineHeight?: number }>(style: T, scale: number): T {
  if (scale === 1) return style;
  const round = (n: number) => Math.round(n * scale * 10) / 10;
  return {
    ...style,
    ...(style.fontSize === undefined ? {} : { fontSize: round(style.fontSize) }),
    ...(style.lineHeight === undefined ? {} : { lineHeight: scaledLineHeight(style.lineHeight * scale) }),
  };
}

/** The scale for the window the app is drawn in now. */
export function useFluidScale(): number {
  return fluidScale(useWindowDimensions().width);
}
