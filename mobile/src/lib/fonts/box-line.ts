/** Inter's own line: its ascent and descent over its size. */
const INTER_LINE = 1.21;
/** The size iOS draws text in when a style names none. */
const DEFAULT_SIZE = 14;

/**
 * The line height a one-line box needs on an iPhone, where without one its words are drawn about three points low.
 * Null where the box needs nothing: it says its own, it holds many lines, or it isn't on an iPhone or iPad.
 */
export function boxLine(os: string, style: { fontSize?: number; lineHeight?: number }, multiline: boolean | undefined): { lineHeight: number } | null {
  if (os !== 'ios' || multiline || style.lineHeight !== undefined) return null;
  return { lineHeight: Math.ceil((style.fontSize ?? DEFAULT_SIZE) * INTER_LINE) };
}
