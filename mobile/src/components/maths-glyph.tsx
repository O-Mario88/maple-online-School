import Svg, { Path, Rect, type SvgProps } from 'react-native-svg';

interface MathsGlyphProps extends SvgProps {
  size?: number;
}

/** The four operations in a square, for Mathematics: Lucide has no such glyph, so it is drawn on the same 24-unit grid. */
export function MathsGlyph({ size = 24, color, strokeWidth, ...rest }: MathsGlyphProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...rest}>
      <Rect x={2.5} y={2.5} width={19} height={19} rx={3} />
      <Path d="M12 2.5v19M2.5 12h19" />
      <Path d="M7.25 5.5v3.5M5.5 7.25h3.5M15 7.25h3.5M6 15.5l2.5 2.5M8.5 15.5l-2.5 2.5M15 15.75h3.5M15 18.25h3.5" />
    </Svg>
  );
}
