import LucideDomIcon from '@/components/lucide-dom-icon';
import { MATHS_SHAPES } from '@/components/maths-glyph-shapes';

interface MathsGlyphProps {
  size?: number;
  color?: string;
  fill?: string;
  strokeWidth?: number;
  'aria-hidden'?: boolean;
}

const MATHS_ICON = { node: MATHS_SHAPES };

/**
 * The Mathematics glyph on the web: a plain DOM svg, drawn the way every Lucide icon is here. The icon set loads on
 * every page, so drawing this one glyph through the native svg library would put that library on every first load.
 */
export function MathsGlyph({ size = 24, color, fill, strokeWidth, 'aria-hidden': ariaHidden }: MathsGlyphProps) {
  return <LucideDomIcon icon={MATHS_ICON} size={size} color={color} fill={fill} strokeWidth={strokeWidth} aria-hidden={ariaHidden} />;
}
