/** The Regions page's map: a circle on each of Maple's countries by how many people it has, and one country's figures. */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Path, Polygon, Polyline } from 'react-native-svg';

import { Growth, Maple, Radii } from '@/constants/maple';

import { AFRICA, MARKETS, OTHERS, UK, UK_SHAPE } from './africaMap';
import { BANDS, facts, firstPicked, MAP, type Market, type Regions, shortName, type Spot, spots, UK_BOX } from './regions';
import { countryName, num } from './usersGrowth';

/** The reference's text on its map, and the smallest it may be on a phone. */
const TEXT = 19.5;
const SMALLEST_TEXT = 9.5;
const NOTE_WIDTH = 12.8;
const NOTE_HEIGHT = 7.9;
const POINTER = 24;
/** The note stays clear of the names down the right of the map. */
const NOTE_RIGHT = 696;
const REACH = 26;

interface Props {
  data: Regions;
  /** How much of the reference's top is left off, where a card has its title over the map instead of on it. */
  crop?: number;
}

/** Where the note about the picked country goes, in the map's units. */
function noteAt(spot: { x: number; y: number; r: number }, size: { width: number; height: number }, crop: number) {
  const over = spot.y - spot.r - POINTER - size.height;
  const below = over < crop;
  const right = spot.x > NOTE_RIGHT ? MAP.width : NOTE_RIGHT;
  return { x: Math.min(Math.max(4, spot.x - size.width * 0.54), right - size.width - 4), y: below ? spot.y + spot.r + POINTER : over, below };
}

export function AdoptionMap({ data, crop = 0 }: Props) {
  const [width, setWidth] = useState(0);
  const [chosen, setChosen] = useState(firstPicked(data));
  const k = width / MAP.width;
  const font = Math.max(SMALLEST_TEXT, TEXT * k);
  const list = spots(data.countries);
  const uk = data.countries.find((c) => c.code === 'GB');
  const picked = data.countries.find((c) => c.code === chosen);
  const spot = list.find((x) => x.market.code === chosen);
  const at = spot ?? (chosen === 'GB' ? { x: UK_BOX.x + UK_BOX.width / 2, y: UK_BOX.y + UK_BOX.height, r: 0 } : undefined);
  const note = at && k > 0 ? noteAt(at, { width: (NOTE_WIDTH * font) / k, height: (NOTE_HEIGHT * font) / k }, crop) : null;
  const place = (x: number, y: number) => ({ left: x * k, top: (y - crop) * k });
  return (
    <View testID="adoption-map" style={[s.stage, { aspectRatio: MAP.width / (MAP.height - crop) }]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 ? (
        <>
          <Svg width="100%" height="100%" viewBox={`0 ${crop} ${MAP.width} ${MAP.height - crop}`} style={StyleSheet.absoluteFill} aria-hidden>
            <Lands />
            {list.map((x) => (
              <Polyline key={x.market.code} points={x.sign.line.map((p) => p.join(',')).join(' ')} stroke={Maple.navy} strokeWidth={2} fill="none" />
            ))}
            {list.map((x) => (
              <Circle key={x.market.code} cx={x.x} cy={x.y} r={x.r} fill={Growth.people} stroke={x === spot ? Growth.picked : Maple.white} strokeWidth={x === spot ? 4 : 3} />
            ))}
            {note && at ? <Polygon points={pointer(at, note)} fill={Growth.note} /> : null}
          </Svg>
          {list.map((x) => (
            <Dot key={x.market.code} spot={x} k={k} crop={crop} onPick={setChosen} />
          ))}
          {list.map((x) => (
            <Sign key={x.market.code} market={x.market} font={font} at={x.sign.end ? { ...place(...x.sign.at), left: undefined, right: width - x.sign.at[0] * k } : place(...x.sign.at)} onPick={setChosen} />
          ))}
          {uk ? <UkBox market={uk} k={k} font={font} at={place(UK_BOX.x, UK_BOX.y)} onPick={setChosen} /> : null}
          <Bands k={k} font={font} at={{ left: 18 * k, bottom: 16 * k }} />
          {note && picked ? <Note market={picked} font={font} at={place(note.x, note.y)} /> : null}
        </>
      ) : null}
    </View>
  );
}

function pointer(at: { x: number; y: number; r: number }, note: { y: number; below: boolean }): string {
  const half = 11;
  const tip = note.below ? at.y + at.r + 4 : at.y - at.r + 2;
  const base = note.below ? tip + POINTER : tip - POINTER - 6;
  return `${at.x - half},${base} ${at.x + half},${base} ${at.x},${tip}`;
}

/** Africa's outlines never change, so they are drawn once. */
function Lands() {
  return (
    <G transform={`translate(${MAP.left} ${MAP.top}) scale(${MAP.scale})`} stroke={Maple.white} strokeWidth={2.2} strokeLinejoin="round">
      <Path d={OTHERS} fill={Growth.land} />
      {Object.entries(MARKETS).map(([code, m]) => (
        <Path key={code} d={m.shape} fill={Growth.market} />
      ))}
    </G>
  );
}

type Pick = (code: string) => void;
type At = { left?: number; right?: number; top: number };

/** The circle itself, for a mouse; the name beside it is the button everyone else uses. */
function Dot({ spot, k, crop, onPick }: { spot: Spot; k: number; crop: number; onPick: Pick }) {
  const size = Math.max(REACH, 2 * spot.r * k);
  const pick = () => onPick(spot.market.code);
  return <Pressable onPress={pick} onHoverIn={pick} accessible={false} focusable={false} tabIndex={-1} aria-hidden style={[s.placed, { width: size, height: size, left: spot.x * k - size / 2, top: (spot.y - crop) * k - size / 2 }]} />;
}

const said = (c: Market) => `${countryName(c.code)}: ${num(c.users)} users. Show its figures`;

function Sign({ market, font, at, onPick }: { market: Market; font: number; at: At; onPick: Pick }) {
  const pick = () => onPick(market.code);
  // Text no longer shrinks with a phone's map, so its lines close up to keep one name off the next.
  const size = { fontSize: font, lineHeight: font * (font > SMALLEST_TEXT ? 1.3 : 1.15) };
  return (
    <Pressable onPress={pick} onHoverIn={pick} onFocus={pick} accessibilityRole="button" accessibilityLabel={said(market)} style={[s.placed, at]}>
      <Text style={[s.name, size]}>{shortName(market.code)}</Text>
      <Text style={[s.count, size]}>{num(market.users)}</Text>
    </Pressable>
  );
}

function UkBox({ market, k, font, at, onPick }: { market: Market; k: number; font: number; at: At; onPick: Pick }) {
  const pick = () => onPick(market.code);
  const size = { fontSize: font, lineHeight: font * 1.45 };
  const tall = UK_BOX.height * k * 0.76;
  const dot = Math.max(5, 16 * k);
  return (
    <Pressable onPress={pick} onHoverIn={pick} onFocus={pick} accessibilityRole="button" accessibilityLabel={said(market)} style={[s.placed, s.box, s.uk, at, { left: undefined, right: (MAP.width - UK_BOX.x - UK_BOX.width) * k, minWidth: UK_BOX.width * k, height: UK_BOX.height * k, gap: 16 * k, paddingHorizontal: 18 * k }]}>
      <Svg width={(tall * UK.width) / UK.height} height={tall} viewBox={`0 0 ${UK.width} ${UK.height}`} aria-hidden>
        <Path d={UK_SHAPE} fill={Growth.marketFar} />
      </Svg>
      <View>
        <Text style={[s.name, size]}>{shortName(market.code)}</Text>
        <View style={[s.line, { gap: 8 * k }]}>
          <View style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: Growth.people }} />
          <Text style={[s.name, size]}>{num(market.users)}</Text>
        </View>
      </View>
    </Pressable>
  );
}

function Bands({ k, font, at }: { k: number; font: number; at: { left: number; bottom: number } }) {
  const small = font * 0.9;
  return (
    <View style={[s.placed, s.box, at, { paddingLeft: 20 * k, paddingRight: 18 * k, paddingVertical: 12 * k, minWidth: 222 * k }]}>
      <Text style={[s.name, { fontSize: small, lineHeight: small * 1.6 }]}>Users (relative)</Text>
      {BANDS.map((b, i) => (
        <View key={b.label} style={[s.line, { gap: 18 * k, height: Math.max(small * 1.3, 36 * k) }]}>
          <View style={[s.band, { width: 34 * k }]}>
            <View style={{ width: 2 * b.r * k, height: 2 * b.r * k, borderRadius: b.r * k, backgroundColor: Growth.bands[i] }} />
          </View>
          <Text style={[s.count, { fontSize: small, lineHeight: small * 1.3 }]}>{b.label}</Text>
        </View>
      ))}
    </View>
  );
}

function Note({ market, font, at }: { market: Market; font: number; at: At }) {
  return (
    <View style={[s.placed, s.note, at, { width: NOTE_WIDTH * font, height: NOTE_HEIGHT * font, paddingHorizontal: font }]} pointerEvents="none" accessibilityLiveRegion="polite">
      <Text style={[s.noteTitle, { fontSize: font * 1.06, lineHeight: font * 1.6 }]} numberOfLines={1}>
        {countryName(market.code)}
      </Text>
      {facts(market).map((f) => (
        <Text key={f} style={[s.noteText, { fontSize: font, lineHeight: font * 1.32 }]} numberOfLines={1}>
          {f}
        </Text>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  stage: { width: '100%', minHeight: (AFRICA.height * MAP.scale) / 4 },
  placed: { position: 'absolute' },
  name: { fontWeight: '700', color: Maple.navy },
  count: { color: Maple.navy },
  line: { flexDirection: 'row', alignItems: 'center' },
  band: { alignItems: 'center' },
  box: { borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control, backgroundColor: Maple.surface },
  uk: { flexDirection: 'row', alignItems: 'center' },
  note: { justifyContent: 'center', borderRadius: 6, backgroundColor: Growth.note },
  noteTitle: { fontWeight: '700', color: Maple.white },
  noteText: { color: Maple.white },
});
