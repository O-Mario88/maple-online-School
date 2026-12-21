import Svg, { Path } from 'react-native-svg';

/** A page with PDF written on it, in the line weight of the app's icons. Decorative: the words beside it name the file. */
export function PdfIcon({ size = 24, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <Path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v4a2 2 0 0 0 2 2h4" />
      <Path strokeWidth={1.2} d="M6.6 18v-5h1.5a1.4 1.4 0 0 1 0 2.8H6.6 M11 13v5h1a2.5 2.5 0 0 0 0-5z M16 18v-5h2.2 M16 15.5h1.8" />
    </Svg>
  );
}
