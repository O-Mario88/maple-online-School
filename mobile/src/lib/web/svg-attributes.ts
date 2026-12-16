/**
 * The attributes of a Lucide icon drawn as a plain DOM <svg> on the web (components/lucide-dom-icon.tsx).
 * React DOM takes camelCase SVG attributes, so the outer element uses strokeWidth, strokeLinecap
 * and strokeLinejoin; child shapes inherit stroke and fill from it.
 */
export interface DomIconOptions {
  size?: number | string;
  color?: string;
  fill?: string;
  strokeWidth?: number | string;
  /** Lucide's grid: every glyph is drawn on a 24 × 24 canvas. */
  canvas?: number;
}

const DEFAULT_SIZE = 24;
const DEFAULT_STROKE = 2;

export function domIconAttributes({ size = DEFAULT_SIZE, color = 'currentColor', fill = 'none', strokeWidth = DEFAULT_STROKE, canvas = DEFAULT_SIZE }: DomIconOptions) {
  return {
    xmlns: 'http://www.w3.org/2000/svg',
    width: size,
    height: size,
    viewBox: `0 0 ${canvas} ${canvas}`,
    fill,
    stroke: color,
    strokeWidth,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  } as const;
}

/** A child shape's attributes: Lucide's own, minus its React key (passed separately). */
export function shapeAttributes(attrs: Readonly<Record<string, string | number>>): Record<string, string | number> {
  const { key: _key, ...rest } = attrs;
  return rest;
}
