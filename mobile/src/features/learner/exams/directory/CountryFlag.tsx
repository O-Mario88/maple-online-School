/** A country's flag, drawn large beside its exam centres (School Connect mockup 02). */
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

import { Icon } from '@/components/icon';
import { Maple } from '@/constants/maple';
import { Palette as P } from '@/constants/palette';

/** Every flag is drawn on the same 90 by 60 field. */
const W = 90;
const H = 60;

function Uganda() {
  const bands = [P.flagUgBlack, P.flagUgYellow, P.flagUgRed, P.flagUgBlack, P.flagUgYellow, P.flagUgRed];
  return (
    <>
      {bands.map((fill, i) => (
        <Rect key={i} y={i * 10} width={W} height={10} fill={fill} />
      ))}
      <Circle cx={45} cy={30} r={10} fill={Maple.white} />
      {/* The grey crowned crane, facing the hoist. */}
      <Path d="M41 23.5 L43.5 24 Q46 25 45 28 Q49 28 51 32 L47.5 34 Q44 33.5 43.4 30 Q43.6 27 42.4 25.2 Z" fill={P.flagUgBlack} />
      <Path d="M42.5 23.8 L41.8 21.6 M43.3 23.6 L43.3 21.2 M44.1 23.8 L45 21.7" stroke={P.flagUgYellow} strokeWidth={0.9} />
      <Path d="M46.5 33.6 L46 38 M46 38 L44.4 38 M47.6 33.6 L49.4 35.6" stroke={P.flagUgBlack} strokeWidth={0.8} />
      <Path d="M48.5 30 L51.5 32.4" stroke={P.flagUgRed} strokeWidth={1.2} />
    </>
  );
}

function Kenya() {
  return (
    <>
      <Rect width={W} height={H} fill={Maple.white} />
      <Rect width={W} height={18} fill={P.flagKeBlack} />
      <Rect y={21} width={W} height={18} fill={P.flagKeRed} />
      <Rect y={42} width={W} height={18} fill={P.flagKeGreen} />
      {/* The shield over two crossed spears. */}
      <Path d="M32 8 L58 52 M58 8 L32 52" stroke={Maple.white} strokeWidth={1.6} />
      <Path d="M30.6 5 L34 9.4 L31.6 10.8 Z M59.4 5 L56 9.4 L58.4 10.8 Z" fill={Maple.white} />
      <G>
        <Ellipse cx={45} cy={30} rx={9} ry={20} fill={P.flagKeRed} />
        <Path d="M36 30 Q36 18 40.5 13 Q43 30 40.5 47 Q36 42 36 30 Z" fill={P.flagKeBlack} />
        <Path d="M54 30 Q54 18 49.5 13 Q47 30 49.5 47 Q54 42 54 30 Z" fill={P.flagKeBlack} />
        <Ellipse cx={45} cy={30} rx={2} ry={5} fill={Maple.white} />
        <Path d="M45 13 Q46.4 17 45 21 Q43.6 17 45 13 Z M45 39 Q46.4 43 45 47 Q43.6 43 45 39 Z" fill={Maple.white} />
      </G>
    </>
  );
}

function Tanzania() {
  return (
    <>
      <Path d={`M0 0 H${W} L0 ${H} Z`} fill={P.flagTzGreen} />
      <Path d={`M${W} 0 V${H} H0 Z`} fill={P.flagTzBlue} />
      <Path d={`M0 ${H} L0 38 L57 0 L${W} 0 L${W} 22 L33 ${H} Z`} fill={P.flagTzYellow} />
      <Path d={`M0 ${H} L0 43 L64.5 0 L${W} 0 L${W} 17 L25.5 ${H} Z`} fill={P.flagTzBlack} />
    </>
  );
}

const FLAGS: Readonly<Record<string, () => React.JSX.Element>> = { Uganda, Kenya, Tanzania };

export function CountryFlag({ country }: { country: string }) {
  const Flag = FLAGS[country];
  if (!Flag)
    return (
      <View style={s.none}>
        <Icon name="globe" size={32} color={Maple.blue} />
      </View>
    );
  return (
    <View style={s.flag} accessible accessibilityRole="image" accessibilityLabel={`${country} flag`}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`}>
        <Flag />
      </Svg>
    </View>
  );
}

const s = StyleSheet.create({
  flag: { width: '100%', aspectRatio: W / H, borderWidth: 1, borderColor: Maple.border },
  none: { width: '100%', aspectRatio: W / H, backgroundColor: Maple.blueSoft, alignItems: 'center', justifyContent: 'center' },
});
