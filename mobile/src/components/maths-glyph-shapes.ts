/** A shape of a glyph on Lucide's 24-unit grid, in the form Lucide keeps its own icons. */
export type GlyphShape = readonly [tag: 'rect' | 'path', attrs: Readonly<Record<string, string | number>>];

/**
 * The four operations in a square, for Mathematics. Lucide has no such glyph, so it is drawn on the same 24-unit
 * grid. iOS and Android draw these shapes through react-native-svg and the web as a plain DOM svg.
 */
export const MATHS_SHAPES: readonly GlyphShape[] = [
  ['rect', { x: 2.5, y: 2.5, width: 19, height: 19, rx: 3 }],
  ['path', { d: 'M12 2.5v19M2.5 12h19' }],
  ['path', { d: 'M7.25 5.5v3.5M5.5 7.25h3.5M15 7.25h3.5M6 15.5l2.5 2.5M8.5 15.5l-2.5 2.5M15 15.75h3.5M15 18.25h3.5' }],
];
