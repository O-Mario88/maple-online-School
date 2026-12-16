/**
 * Lucide's icon drawn as a plain DOM <svg>, for the web only. metro.config.js swaps it in for
 * lucide-react-native's own Icon (which draws through react-native-svg) when bundling for the
 * web, so the first page load doesn't carry react-native-svg just for icons. iOS and Android
 * keep lucide-react-native as it is.
 */
import { createElement, forwardRef, type Ref } from 'react';

import { domIconAttributes, shapeAttributes } from '@/lib/web/svg-attributes';

type Shape = readonly [tag: string, attrs: Readonly<Record<string, string | number>>];

interface LucideDomIconProps {
  icon: { node: readonly Shape[]; size?: number };
  size?: number | string;
  color?: string;
  fill?: string;
  strokeWidth?: number | string;
  'aria-hidden'?: boolean;
}

/** Keeps the svg a block box, so it sits in a flex row like react-native-svg's did. */
const BOX = { display: 'block', flexShrink: 0 } as const;

const LucideDomIcon = forwardRef(function LucideDomIcon(
  { icon, size, color, fill, strokeWidth, 'aria-hidden': ariaHidden }: LucideDomIconProps,
  ref: Ref<SVGSVGElement>,
) {
  const attributes = domIconAttributes({ size, color, fill, strokeWidth, canvas: icon.size });
  return createElement(
    'svg',
    { ref, ...attributes, style: BOX, 'aria-hidden': ariaHidden, focusable: 'false' },
    icon.node.map(([tag, attrs], index) => createElement(tag, { key: String(attrs.key ?? index), ...shapeAttributes(attrs) })),
  );
});

export default LucideDomIcon;
