/** Retention's charts: how long a school's people stay beside others, free months that became paid, and terms renewed. */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import { Growth, Maple } from '@/constants/maple';
import { FONT } from '@/features/command/kit/CmdCharts';

import { curvePath, DAY_NAMES, namedPoints, type RetentionRates, shareAxis, termMonths, type TrialPoint } from './retention';
import { monthDay } from './engagement';

export const CURVES = {
  school: { label: 'School', color: Growth.school, ground: Growth.schoolLabel },
  independent: { label: 'Independent', color: Growth.independent, ground: Growth.independentLabel },
} as const;
type Curve = RetentionRates['curves'][number];

const TOP = 10;
const LAST_DAY = 5;
const useWidth = () => {
  const [width, setWidth] = useState(0);
  return { width, onLayout: (e: { nativeEvent: { layout: { width: number } } }) => setWidth(e.nativeEvent.layout.width) };
};
/** The days a curve has a figure for: a short history stops early. */
const known = (c: Curve) => c.kept.flatMap((pct, i) => (pct === null ? [] : [{ i, pct }]));
const saidCurve = (c: Curve) => `${CURVES[c.key].label}: ${known(c).map((k) => `${DAY_NAMES[k.i]} ${k.pct}%`).join(', ') || 'nobody yet'}`;

const LABEL_HEIGHT = 27;
/** Where each curve's name goes: the upper above its line's end, the lower below. */
function endLabels(curves: readonly Curve[], y: (pct: number) => number) {
  const ends = curves.flatMap((c) => {
    const at = known(c);
    // A label is as wide as a day's gap, so the upper one also clears the point before the end.
    return at.length ? [{ key: c.key, ...at[at.length - 1], clears: Math.max(...at.slice(-2).map((k) => k.pct)) }] : [];
  });
  const highest = Math.max(...ends.map((e) => e.pct));
  let above = false;
  return ends.map((e) => {
    const up = e.pct === highest && !above;
    above = above || up;
    return { ...e, top: up ? y(e.clears) - LABEL_HEIGHT - 7 : y(e.pct) + 10 };
  });
}

export function CurveChart({ curves, height, desk }: { curves: readonly Curve[]; height: number; desk: boolean }) {
  const { width, onLayout } = useWidth();
  const left = desk ? 48 : 36;
  const pad = desk ? 16 : 6;
  const foot = desk ? 26 : 22;
  const plot = height - TOP - foot;
  const x = (i: number) => left + pad + (i / LAST_DAY) * (width - left - pad * 2 - (desk ? 20 : 6));
  const y = (pct: number) => TOP + plot - (pct / 100) * plot;
  const ticks = desk ? 10 : 4;
  return (
    <View style={{ height }} onLayout={onLayout} accessible accessibilityRole="image" accessibilityLabel={curves.map(saidCurve).join('. ')}>
      {width > 0 ? (
        <Svg width={width} height={height}>
          {Array.from({ length: ticks + 1 }, (_, i) => (i * 100) / ticks).map((t) => (
            <G key={t}>
              <Line x1={left} x2={width} y1={y(t)} y2={y(t)} stroke={Maple.border} strokeWidth={1} />
              <SvgText fontFamily={FONT} x={desk ? left - 12 : 0} y={y(t) + 4} fontSize={desk ? 12.4 : 11.4} fill={desk ? Maple.navy : Maple.secondary} textAnchor={desk ? 'end' : 'start'}>{`${t}%`}</SvgText>
            </G>
          ))}
          {DAY_NAMES.slice(0, LAST_DAY + 1).map((d, i) => (
            <G key={d}>
              {desk ? <Line x1={x(i)} x2={x(i)} y1={TOP} y2={y(0) + 4} stroke={Maple.border} strokeWidth={1} /> : null}
              <SvgText fontFamily={FONT} x={x(i)} y={height - 5} fontSize={desk ? 12.6 : 11.4} fill={Maple.navy} textAnchor="middle">
                {d}
              </SvgText>
            </G>
          ))}
          {desk ? <Path d={`M${left},${TOP} L${left},${y(0)} L${width},${y(0)}`} stroke={Maple.borderStrong} strokeWidth={1.4} fill="none" /> : null}
          {curves.map((c) => {
            const at = known(c);
            const color = desk || c.key === 'school' ? CURVES[c.key].color : Growth.weekly;
            return (
              <G key={c.key}>
                <Path d={curvePath(at.map((k) => x(k.i)), at.map((k) => y(k.pct)))} stroke={color} strokeWidth={desk ? 2.6 : 2.4} fill="none" strokeLinejoin="round" />
                {desk ? at.map((k) => <Circle key={k.i} cx={x(k.i)} cy={y(k.pct)} r={4.6} fill={Maple.white} stroke={color} strokeWidth={2} />) : null}
              </G>
            );
          })}
          {desk
            ? endLabels(curves, y).map((l) => {
                const look = CURVES[l.key];
                const wide = l.key === 'school' ? 100 : 135;
                const from = Math.min(width - wide, x(l.i) - wide + 34);
                return (
                  <G key={l.key}>
                    <Rect x={from} y={l.top} width={wide} height={LABEL_HEIGHT} rx={5} fill={look.ground} />
                    <SvgText fontFamily={FONT} x={from + 11} y={l.top + 18} fontSize={13} fontWeight="600" fill={Maple.white}>
                      {look.label}
                    </SvgText>
                    <SvgText fontFamily={FONT} x={from + wide - 11} y={l.top + 18} fontSize={13} fontWeight="600" fill={Maple.white} textAnchor="end">{`${l.pct}%`}</SvgText>
                  </G>
                );
              })
            : null}
        </Svg>
      ) : null}
    </View>
  );
}

/** A percentage's axis: its lines, figures, and the upright beside them. */
function ShareLines({ ticks, left, width, y }: { ticks: readonly number[]; left: number; width: number; y: (pct: number) => number }) {
  const foot = y(ticks[0]);
  return (
    <G>
      {ticks.map((t) => (
        <G key={t}>
          <Line x1={left} x2={width} y1={y(t)} y2={y(t)} stroke={Maple.border} strokeWidth={1} />
          <SvgText fontFamily={FONT} x={left - 10} y={y(t) + 4} fontSize={12.2} fill={Maple.navy} textAnchor="end">{`${t}%`}</SvgText>
        </G>
      ))}
      <Path d={`M${left},${TOP} L${left},${foot} L${width},${foot}`} stroke={Maple.borderStrong} strokeWidth={1.4} fill="none" />
    </G>
  );
}

const TRIAL_LABELS = 8;
const ROOM_FOR_MARKS = 9;

export function TrialChart({ points, height }: { points: readonly TrialPoint[]; height: number }) {
  const { width, onLayout } = useWidth();
  const left = 41;
  const foot = 24;
  const { low, high, ticks } = shareAxis(points.map((p) => p.pct), 5, 20);
  const plot = height - TOP - foot;
  const end = points.length - 1;
  const x = (i: number) => left + 11 + (end > 0 ? i / end : 0.5) * (width - left - 26);
  const y = (pct: number) => TOP + plot - ((pct - low) / (high - low)) * plot;
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.pct).toFixed(1)}`).join(' ');
  const marks = end === 0 || (width - left) / Math.max(1, end) > ROOM_FOR_MARKS;
  const label = points.length ? `From ${points[0].pct}% of those who signed up on ${monthDay(points[0].day)} to ${points[end].pct}% on ${monthDay(points[end].day)}` : 'Nobody’s free month has ended yet';
  return (
    <View style={{ height }} onLayout={onLayout} accessible accessibilityRole="image" accessibilityLabel={label}>
      {width > 0 ? (
        <Svg width={width} height={height}>
          <ShareLines ticks={ticks} left={left} width={width - 4} y={y} />
          {points.length ? <Path d={`${line} L${x(end)},${y(low)} L${x(0)},${y(low)} Z`} fill={Growth.school} opacity={0.17} /> : null}
          <Path d={line} stroke={Growth.school} strokeWidth={2.4} fill="none" strokeLinejoin="round" />
          {marks ? points.map((p, i) => <Circle key={p.day} cx={x(i)} cy={y(p.pct)} r={3.6} fill={Maple.white} stroke={Growth.school} strokeWidth={1.8} />) : null}
          {namedPoints(points.length, TRIAL_LABELS).map((i) => (
            <SvgText key={points[i].day} fontFamily={FONT} x={x(i)} y={height - 4} fontSize={11.2} fill={Maple.navy} textAnchor="middle">
              {monthDay(points[i].day)}
            </SvgText>
          ))}
        </Svg>
      ) : null}
    </View>
  );
}

export function TermChart({ terms, height }: { terms: RetentionRates['renewal']['terms']; height: number }) {
  const { width, onLayout } = useWidth();
  const left = 49;
  const foot = 38;
  const known = terms.flatMap((t) => (t.pct === null ? [] : [t.pct]));
  const { low, high, ticks } = shareAxis(known, 10, 40);
  const plot = height - TOP - foot;
  const y = (pct: number) => TOP + plot - ((pct - low) / (high - low)) * plot;
  const slot = (width - left - 6) / Math.max(1, terms.length);
  const bar = slot * 0.77;
  const label = terms.map((t) => `Term ${t.term} ${t.year}: ${t.pct === null ? 'not known' : `${t.pct}%`}`).join(', ');
  return (
    <View style={{ height }} onLayout={onLayout} accessible accessibilityRole="image" accessibilityLabel={label || 'No terms to compare yet'}>
      {width > 0 ? (
        <Svg width={width} height={height}>
          <ShareLines ticks={ticks} left={left} width={width} y={y} />
          {terms.map((t, i) => {
            const mid = left + 3 + slot * (i + 0.5);
            return (
              <G key={`${t.year}-${t.term}`}>
                {t.pct === null ? null : <Rect x={mid - bar / 2} y={y(t.pct)} width={bar} height={y(low) - y(t.pct)} rx={2} fill={Growth.terms[Math.max(0, Growth.terms.length - terms.length + i)]} />}
                <Rect x={mid - 21} y={y(t.pct ?? low) - 21} width={42} height={16} fill={Maple.surface} />
                <SvgText fontFamily={FONT} x={mid} y={y(t.pct ?? low) - 8} fontSize={12.4} fontWeight="500" fill={Maple.navy} textAnchor="middle">
                  {t.pct === null ? '—' : `${t.pct}%`}
                </SvgText>
                <SvgText fontFamily={FONT} x={mid} y={height - 21} fontSize={12} fill={Maple.navy} textAnchor="middle">{`Term ${t.term}`}</SvgText>
                <SvgText fontFamily={FONT} x={mid} y={height - 5} fontSize={12} fill={Maple.navy} textAnchor="middle">{`(${termMonths(t.term)})`}</SvgText>
              </G>
            );
          })}
        </Svg>
      ) : null}
    </View>
  );
}

/** The mark beside a curve's name in the legend. */
export function CurveMark({ color }: { color: string }) {
  return (
    <Svg width={34} height={12} style={s.mark}>
      <Line x1={1} x2={33} y1={6} y2={6} stroke={color} strokeWidth={2.6} />
      <Circle cx={17} cy={6} r={4.4} fill={Maple.white} stroke={color} strokeWidth={2} />
    </Svg>
  );
}

const s = StyleSheet.create({ mark: { flexShrink: 0 } });
