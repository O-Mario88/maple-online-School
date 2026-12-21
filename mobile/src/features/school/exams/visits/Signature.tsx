/** A signature as it was drawn, and the sheet it is drawn on with a finger, a pen or the mouse. */
import { useRef, useState } from 'react';
import { type GestureResponderEvent, Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';

import { Maple, Radii, TypeScale } from '@/constants/maple';

import type { Strokes } from './examVisits';

/** The sheet's size in the units a signature is kept in, whatever the screen's. */
const WIDTH = 600;
const HEIGHT = 240;
const LINE = 4;
/** Points closer than this add nothing to the line. */
const STEP = 4;

function Lines({ strokes }: { strokes: Strokes }) {
  return (
    <Svg width="100%" height="100%" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
      {strokes.map((line, i) => (
        <Polyline key={i} points={line.join(' ')} fill="none" stroke={Maple.navy} strokeWidth={LINE} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </Svg>
  );
}

export function SignatureDrawing({ strokes, name }: { strokes: Strokes; name: string }) {
  return (
    <View style={s.sheet} accessible accessibilityRole="image" accessibilityLabel={`Signature of ${name}`}>
      <Lines strokes={strokes} />
    </View>
  );
}

const within = (v: number, most: number) => Math.min(most, Math.max(0, Math.round(v)));

export function SignaturePad({ strokes, onChange, hint }: { strokes: Strokes; onChange: (s: Strokes) => void; hint: string }) {
  const width = useRef(WIDTH);
  const line = useRef<number[]>([]);
  const [drawing, setDrawing] = useState<number[]>([]);
  const point = (e: GestureResponderEvent) => {
    const scale = WIDTH / width.current;
    const x = within(e.nativeEvent.locationX * scale, WIDTH);
    const y = within(e.nativeEvent.locationY * scale, HEIGHT);
    const [lastX, lastY] = line.current.slice(-2);
    if (line.current.length > 0 && Math.abs(x - lastX) + Math.abs(y - lastY) < STEP) return;
    line.current = [...line.current, x, y];
    setDrawing(line.current);
  };
  const lift = () => {
    // A tap leaves a dot, such as the one after an initial.
    const [x, y] = line.current;
    const done = line.current.length === 2 ? [x, y, within(x + 1, WIDTH), y] : line.current;
    line.current = [];
    setDrawing([]);
    if (done.length > 0) onChange([...strokes, done]);
  };
  return (
    <View
      style={[s.sheet, s.pad, noScroll]}
      accessibilityLabel={hint}
      onLayout={(e) => {
        width.current = e.nativeEvent.layout.width || WIDTH;
      }}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={point}
      onResponderMove={point}
      onResponderRelease={lift}
      onResponderTerminate={lift}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Lines strokes={drawing.length > 2 ? [...strokes, drawing] : strokes} />
      </View>
      {strokes.length === 0 && drawing.length === 0 ? (
        <Text style={s.hint} pointerEvents="none">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

/** On the web, drawing with a finger must not scroll the page. */
const noScroll = Platform.select({ web: { touchAction: 'none', userSelect: 'none', cursor: 'crosshair' } as object, default: {} });

const s = StyleSheet.create({
  sheet: { width: '100%', aspectRatio: WIDTH / HEIGHT, borderWidth: 1, borderColor: Maple.borderStrong, borderRadius: Radii.control, backgroundColor: Maple.surface, overflow: 'hidden' },
  pad: { alignItems: 'center', justifyContent: 'center' },
  hint: { ...TypeScale.bodySecondary, color: Maple.muted },
});
