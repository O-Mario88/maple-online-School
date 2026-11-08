/**
 * How the web image (components/image-view.web.tsx) reads expo-image's props: the source's URL,
 * and contentFit / contentPosition as CSS object-fit / object-position on a plain <img>.
 */
export type ContentFit = 'cover' | 'contain' | 'fill' | 'none' | 'scale-down';
type Offset = string | number;
export type ContentPosition = string | { top?: Offset; bottom?: Offset; left?: Offset; right?: Offset };

type Source = string | number | null | undefined | { uri?: string } | readonly { uri?: string }[];

/** The URL to load: a string, a {uri} object (bundled assets are these on the web), or the first of a list. */
export function imageUri(source: Source | unknown): string | undefined {
  if (typeof source === 'string') return source || undefined;
  if (Array.isArray(source)) return imageUri(source[0]);
  if (source && typeof source === 'object' && 'uri' in source && typeof source.uri === 'string') return source.uri || undefined;
  return undefined;
}

export function objectFit(fit: ContentFit | undefined): ContentFit {
  return fit ?? 'cover';
}

const css = (v: Offset): string => (typeof v === 'number' ? `${v}px` : v);

/**
 * expo-image positions: one or two keywords ("top", "top left") or offsets ({ top: '13%', left: '50%' }).
 * A single keyword centres the other axis, as CSS does.
 */
export function objectPosition(position: ContentPosition | undefined): string {
  if (position === undefined) return 'center';
  if (typeof position === 'string') return position.trim() || 'center';
  const x = position.left !== undefined ? css(position.left) : position.right !== undefined ? `right ${css(position.right)}` : 'center';
  const y = position.top !== undefined ? css(position.top) : position.bottom !== undefined ? `bottom ${css(position.bottom)}` : 'center';
  return `${x} ${y}`;
}
