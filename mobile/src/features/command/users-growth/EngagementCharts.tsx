/** Engagement's charts: activity day by day, the small line in each product's row, and study time beside mastery. */
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';

import { Growth, Maple, Radii } from '@/constants/maple';
import { Elevation } from '@/constants/theme';
import { FONT } from '@/features/command/kit/CmdCharts';
import { HIDDEN } from '@/lib/hidden';

import { monthDay, type Rates, scaleFor, thousands, type TrendDay } from './engagement';
import { num } from './usersGrowth';

export const LINES = [
  { key: 'monthly', short: 'MAU', label: 'MAU (monthly active users)', color: Growth.monthly },
  { key: 'weekly', short: 'WAU', label: 'WAU (weekly active users)', color: Growth.weekly },
  { key: 'daily', short: 'DAU', label: 'DAU (daily active users)', color: Growth.daily },
] as const;

const TOP = 8;
const FOOT = 24;
const TIP = 128;
const TIP_GAP = 14;

const path = (xs: readonly number[], ys: readonly number[]) => ys.map((y, i) => `${i === 0 ? 'M' : 'L'}${xs[i].toFixed(1)},${y.toFixed(1)}`).join(' ');
const useWidth = () => {
  const [width, setWidth] = useState(0);
  return { width, onLayout: (e: { nativeEvent: { layout: { width: number } } }) => setWidth(e.nativeEvent.layout.width) };
};

function Tip({ day, x, width }: { day: TrendDay; x: number; width: number }) {
  const left = x + TIP_GAP + TIP > width ? x - TIP_GAP - TIP : x + TIP_GAP;
  return (
    <View style={[s.tip, { left }]} pointerEvents="none" {...HIDDEN}>
      <Text style={s.tipDay}>{monthDay(day.day)}</Text>
      {LINES.map((l) => (
        <View key={l.key} style={s.tipRow}>
          <View style={[s.dot, { backgroundColor: l.color }]} />
          <Text style={s.tipText}>{`${l.short}: ${num(day[l.key])}`}</Text>
        </View>
      ))}
    </View>
  );
}

const said = (d: TrendDay) => `${monthDay(d.day)}: ${LINES.map((l) => `${num(d[l.key])} ${l.key}`).join(', ')}`;

/**
 * People active each day, in the 7 days up to it and in the 30. Pointing at a day, pressing it, or moving with the
 * arrow keys opens its figures; `opens` is the day it starts on, if any.
 */
export function TrendChart({ trend, labels, height, desk, opens = null }: { trend: readonly TrendDay[]; labels: readonly (string | null)[]; height: number; desk: boolean; opens?: number | null }) {
  const { width, onLayout } = useWidth();
  const [picked, setPicked] = useState<number | null>(opens);
  const end = trend.length - 1;
  const at = picked === null ? null : Math.min(picked, end);
  const left = desk ? 52 : 38;
  const right = desk ? 24 : 8;
  const plot = height - TOP - FOOT;
  const { step, top } = scaleFor(Math.max(...trend.map((d) => d.monthly)), desk ? 9 : 4);
  const x = (i: number) => left + (end > 0 ? (i / end) * (width - left - right) : 0);
  const y = (v: number) => TOP + plot - (v / top) * plot;
  const xs = trend.map((_, i) => x(i));
  const slot = (width - left - right) / Math.max(1, end);
  const move = (by: number) => setPicked((was) => Math.min(end, Math.max(0, (was ?? end + (by < 0 ? 1 : 0)) + by)));
  // React Native's types don't know the browser's keys.
  const keys = Platform.OS === 'web' ? ({ tabIndex: 0, onKeyDown: (e: KeyboardEvent) => {
    const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (by === 0) return;
    e.preventDefault();
    move(by);
  } } as object) : {};
  return (
    <View
      style={{ height }}
      onLayout={onLayout}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="People active day by day"
      aria-valuemin={0}
      aria-valuemax={end}
      aria-valuenow={at ?? end}
      aria-valuetext={said(trend[at ?? end])}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => move(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      {...keys}>
      {width > 0 ? (
        <>
          <Svg width={width} height={height}>
            <Defs>
              {LINES.map((l) => (
                <LinearGradient key={l.key} id={`trend-${l.key}`} x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={l.color} stopOpacity={0.13} />
                  <Stop offset="1" stopColor={l.color} stopOpacity={0.02} />
                </LinearGradient>
              ))}
            </Defs>
            {Array.from({ length: Math.round(top / step) + 1 }, (_, i) => (
              <G key={i}>
                <Line x1={left} x2={width - (desk ? right : 0)} y1={y(i * step)} y2={y(i * step)} stroke={Maple.border} strokeWidth={1} />
                <SvgText fontFamily={FONT} x={left - 10} y={y(i * step) + 4} fontSize={desk ? 12 : 11} fill={desk ? Maple.body : Maple.secondary} textAnchor="end">
                  {desk ? num(i * step) : thousands(i * step)}
                </SvgText>
              </G>
            ))}
            {desk ? <Line x1={left} x2={left} y1={TOP} y2={TOP + plot} stroke={Maple.borderStrong} strokeWidth={1} /> : null}
            {LINES.map((l) => {
              const line = path(xs, trend.map((d) => y(d[l.key])));
              return (
                <G key={l.key}>
                  {desk ? <Path d={`${line} L${x(end)},${y(0)} L${x(0)},${y(0)} Z`} fill={`url(#trend-${l.key})`} /> : null}
                  <Path d={line} stroke={l.color} strokeWidth={desk ? 2 : 2.4} fill="none" strokeLinejoin="round" />
                  {desk ? trend.map((d, i) => <Circle key={d.day} cx={x(i)} cy={y(d[l.key])} r={slot > 14 ? 3.4 : 1.6} fill={l.color} />) : null}
                </G>
              );
            })}
            {at === null ? null : (
              <G>
                <Line x1={x(at)} x2={x(at)} y1={y(trend[at].monthly)} y2={y(0)} stroke={Maple.body} strokeWidth={1} strokeDasharray="3 2" />
                {LINES.map((l) => (
                  <Circle key={l.key} cx={x(at)} cy={y(trend[at][l.key])} r={5.6} fill={l.color} stroke={Maple.white} strokeWidth={1} />
                ))}
              </G>
            )}
            {labels.map((l, i) =>
              l ? (
                <SvgText key={trend[i].day} fontFamily={FONT} x={x(i)} y={height - 6} fontSize={desk ? 11.4 : 11} fill={Maple.navy} textAnchor={!desk && i === end ? 'end' : 'middle'}>
                  {l}
                </SvgText>
              ) : null,
            )}
          </Svg>
          <View style={[s.slots, { left: left - slot / 2, right: right - slot / 2 }]} {...HIDDEN}>
            {trend.map((d, i) => (
              <Pressable key={d.day} style={s.slot} focusable={false} accessible={false} tabIndex={-1} onHoverIn={() => setPicked(i)} onPress={() => setPicked(i)} />
            ))}
          </View>
          {at === null ? null : <Tip day={trend[at]} x={x(at)} width={width} />}
        </>
      ) : null}
    </View>
  );
}

/** A product's people day by day, as the 7 days up to each so weekends don't drown the direction. */
export function Sparkline({ daily, width = 116, height = 26, id }: { daily: readonly number[]; width?: number; height?: number; id: string }) {
  const WEEK = 7;
  const smooth = daily.map((_, i) => {
    const days = daily.slice(Math.max(0, i - WEEK + 1), i + 1);
    return days.reduce((sum, n) => sum + n, 0) / days.length;
  });
  const [low, high] = [Math.min(...smooth), Math.max(...smooth)];
  const xs = smooth.map((_, i) => 1 + (i / Math.max(1, smooth.length - 1)) * (width - 2));
  const line = path(xs, smooth.map((v) => height - 6 - ((v - low) / Math.max(1, high - low)) * (height - 10)));
  return (
    <Svg width={width} height={height} {...HIDDEN}>
      <Defs>
        <LinearGradient id={`spark-${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={Growth.monthly} stopOpacity={0.3} />
          <Stop offset="1" stopColor={Growth.monthly} stopOpacity={0.03} />
        </LinearGradient>
      </Defs>
      <Path d={`${line} L${width - 1},${height} L1,${height} Z`} fill={`url(#spark-${id})`} />
      <Path d={line} stroke={Growth.monthly} strokeWidth={2} fill="none" strokeLinejoin="round" />
    </Svg>
  );
}

const MASTERY_TICKS = 10;
const MINUTE_TICKS = 5;

/** Each assessed learner's study minutes beside their mastery, unnamed; the box holds much study and little mastery. */
export function MasteryChart({ mastery, days, height, desk }: { mastery: Rates['mastery']; days: number; height: number; desk: boolean }) {
  const { width, onLayout } = useWidth();
  const left = desk ? 62 : 12;
  const right = desk ? 20 : 8;
  const foot = desk ? 44 : 8;
  const plot = height - TOP - foot;
  // A hundred minutes a day across, or more when somebody studied more.
  const part = (days * 100) / MINUTE_TICKS;
  const across = Math.max(MINUTE_TICKS, Math.ceil(Math.max(0, ...mastery.points.map((p) => p.minutes)) / part)) * part;
  const x = (m: number) => left + (m / across) * (width - left - right);
  const y = (p: number) => TOP + plot - (p / 100) * plot;
  const { high_effort_minutes: effort, low_mastery: low } = mastery;
  const label =
    mastery.learners === null
      ? 'Too few assessed learners to show'
      : `${num(mastery.learners)} assessed learners. ${num(mastery.flagged ?? 0)} studied ${num(effort)} minutes or more and mastered less than ${low}%.`;
  return (
    <View style={{ height }} onLayout={onLayout} accessible accessibilityRole="image" accessibilityLabel={label}>
      {width > 0 ? (
        <Svg width={width} height={height}>
          {desk
            ? Array.from({ length: MASTERY_TICKS + 1 }, (_, i) => (
                <G key={i}>
                  <Line x1={left} x2={width - right} y1={y(i * 10)} y2={y(i * 10)} stroke={Maple.border} strokeWidth={1} />
                  <SvgText fontFamily={FONT} x={left - 9} y={y(i * 10) + 4} fontSize={11.6} fill={Maple.navy} textAnchor="end">{`${i * 10}%`}</SvgText>
                </G>
              ))
            : null}
          {desk
            ? Array.from({ length: Math.round(across / part) + 1 }, (_, i) => (
                <G key={i}>
                  <Line x1={x(i * part)} x2={x(i * part)} y1={TOP} y2={y(0)} stroke={Maple.border} strokeWidth={1} />
                  <SvgText fontFamily={FONT} x={x(i * part)} y={y(0) + 18} fontSize={11.6} fill={Maple.navy} textAnchor="middle">
                    {num(i * part)}
                  </SvgText>
                </G>
              ))
            : null}
          <Rect x={x(effort)} y={y(low)} width={x(across) - x(effort)} height={y(0) - y(low)} fill={Growth.amberSoft} />
          {desk ? (
            <G>
              <Line x1={x(effort)} x2={x(effort)} y1={TOP} y2={y(low)} stroke={Maple.muted} strokeWidth={1} strokeDasharray="4 3" />
              <Path d={`M${x(effort)},${y(0)} L${x(effort)},${y(low)} L${x(across)},${y(low)}`} stroke={Growth.daily} strokeWidth={1.2} strokeDasharray="4 3" fill="none" />
            </G>
          ) : null}
          <Path d={`M${left},${TOP} L${left},${y(0)} L${width - right},${y(0)}`} stroke={Maple.borderStrong} strokeWidth={1} fill="none" />
          {mastery.points.map((p, i) => (
            <Circle key={i} cx={x(p.minutes)} cy={y(p.mastery)} r={3.6} fill={p.flagged ? Growth.amberBar : Growth.monthly} opacity={0.92} />
          ))}
          {desk ? (
            <G>
              <SvgText fontFamily={FONT} x={x(across) - 9} y={y(24)} fontSize={12.4} fontWeight="600" fill={Growth.amberText} textAnchor="end">
                High effort,
              </SvgText>
              <SvgText fontFamily={FONT} x={x(across) - 9} y={y(24) + 17} fontSize={12.4} fontWeight="600" fill={Growth.amberText} textAnchor="end">
                low mastery
              </SvgText>
              <SvgText fontFamily={FONT} x={left + (width - left - right) / 2} y={height - 5} fontSize={12} fill={Maple.navy} textAnchor="middle">
                {`Engagement minutes (last ${days} days)`}
              </SvgText>
              <SvgText fontFamily={FONT} x={12} y={TOP + plot / 2} fontSize={12} fill={Maple.navy} textAnchor="middle" transform={`rotate(-90 12 ${TOP + plot / 2})`}>
                Assessment mastery
              </SvgText>
            </G>
          ) : null}
        </Svg>
      ) : null}
      {mastery.learners === null ? (
        <View style={s.few} {...HIDDEN}>
          <Text style={s.fewText}>Too few assessed learners to show.</Text>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  slots: { position: 'absolute', top: 0, bottom: 0, flexDirection: 'row' },
  slot: { flex: 1 },
  tip: { position: 'absolute', top: -30, width: TIP, gap: 2, paddingHorizontal: 12, paddingVertical: 8, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface, ...Elevation.floating },
  tipDay: { fontSize: 12.5, lineHeight: 18, fontWeight: '700', color: Maple.navy },
  tipRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tipText: { fontSize: 11.6, lineHeight: 17, color: Maple.navy },
  dot: { width: 9, height: 9, borderRadius: 5 },
  few: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
  fewText: { fontSize: 13, lineHeight: 18, color: Maple.secondary },
});
