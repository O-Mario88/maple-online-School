import Svg, { Path, Rect, type SvgProps } from 'react-native-svg';

import { MATHS_SHAPES } from '@/components/maths-glyph-shapes';

interface MathsGlyphProps extends SvgProps {
  size?: number;
}

/** The four operations in a square, for Mathematics, on iOS and Android. The web draws maths-glyph.web.tsx. */
export function MathsGlyph({ size = 24, color, strokeWidth, ...rest }: MathsGlyphProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...rest}>
      {MATHS_SHAPES.map(([tag, attrs]) => (tag === 'rect' ? <Rect key="square" {...attrs} /> : <Path key={String(attrs.d)} {...attrs} />))}
    </Svg>
  );
}
