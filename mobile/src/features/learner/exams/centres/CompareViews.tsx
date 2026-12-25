/**
 * Compare Schools (Edwin's School Connect mockup 05, approved 19 Dec 2026): the schools a learner chose, side by side
 * for a sitting, each fact in a row of its own, and the one to register through. On a phone, where columns would be too
 * narrow to read, each fact lists the schools under it. The design build draws the sample; the real page passes its
 * actions (LiveCompare).
 */
import { StyleSheet, Text, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';
import Svg, { Circle, Path, Text as SvgText } from 'react-native-svg';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Button, ErrorText, Tap, usePageTitle } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { L } from '@/features/learner/frame/LightFrame';
import { INTER, PAGE_TITLE } from '@/lib/fonts/type';
import type { IconName } from '@/lib/icons';

import { Crumbs, Frame } from './CentresFrame';
import type { CompareCell, ComparePage, CompareRow, CompareSchool, CompareTrend } from './compare';

/** What the real page does when a control is pressed; the design build leaves them out. */
export interface CompareLive {
  onHome?: () => void;
  onDiscover?: () => void;
  onSchool?: (school: CompareSchool) => void;
  onSelect?: (school: CompareSchool) => void;
  onApplication?: (id: number) => void;
  /** The school whose application is starting. */
  selecting?: number;
  error?: string;
}

interface Props {
  page: ComparePage;
  live?: CompareLive;
}

/** The narrowest a column of the table can be. */
const COLUMN = 180;
const CHART = { width: 260, narrow: 176, height: 86, side: 16, top: 26, base: 66 };
const TONE_INK = { good: Maple.successText, warn: Maple.warningText, bad: Maple.errorText } as const;
const TONE_ICON: Record<NonNullable<CompareCell['tone']>, IconName> = { good: 'verified', warn: 'alert', bad: 'ban' };
const TREND_INK = { up: Maple.successText, down: Maple.errorText, level: L.body } as const;
const TREND_ICON: Record<CompareTrend['direction'], IconName> = { up: 'arrowUp', down: 'arrowDown', level: 'minus' };

/** Each year's pass rate over its year, joined by a line. */
function TrendChart({ trend, narrow }: { trend: CompareTrend; narrow?: boolean }) {
  const { height, side, top, base } = CHART;
  const width = narrow ? CHART.narrow : CHART.width;
  const low = Math.min(...trend.rates);
  const range = Math.max(...trend.rates) - low || 1;
  const step = (width - side * 2) / Math.max(trend.rates.length - 1, 1);
  const dots = trend.rates.map((rate, i) => ({ rate, year: trend.years[i], x: side + i * step, y: base - 8 - ((rate - low) / range) * (base - 8 - top) }));
  const line = dots.map((d, i) => `${i ? 'L' : 'M'}${d.x},${d.y}`).join(' ');
  const ink = TREND_INK[trend.direction];
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`Pass rates: ${dots.map((d) => `${d.year}, ${d.rate}%`).join('; ')}`} style={s.chart}>
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
        <Path d={`${line} L${dots[dots.length - 1].x},${base} L${side},${base} Z`} fill={ink} opacity={0.1} />
        <Path d={`M${side},${base} H${width - side}`} stroke={Maple.border} strokeWidth={1} />
        <Path d={line} stroke={ink} strokeWidth={2} fill="none" />
        {dots.map((d) => (
          <Circle key={d.year} cx={d.x} cy={d.y} r={3.5} fill={L.white} stroke={ink} strokeWidth={2} />
        ))}
        {dots.map((d) => (
          <SvgText key={`rate-${d.year}`} x={d.x} y={d.y - 9} fontFamily={INTER} fontSize={12} fontWeight="600" fill={L.navy} textAnchor="middle">
            {`${d.rate}%`}
          </SvgText>
        ))}
        {dots.map((d) => (
          <SvgText key={`year-${d.year}`} x={d.x} y={height - 4} fontFamily={INTER} fontSize={12} fill={L.body} textAnchor="middle">
            {d.year}
          </SvgText>
        ))}
      </Svg>
    </View>
  );
}

function Trend({ trend, narrow }: { trend: CompareTrend; narrow?: boolean }) {
  const ink = TREND_INK[trend.direction];
  return (
    <View style={narrow ? s.trendNarrow : s.trend}>
      <TrendChart trend={trend} narrow={narrow} />
      {trend.change ? (
        <View style={s.change}>
          <View style={s.tight}>
            <Icon name={TREND_ICON[trend.direction]} size={14} color={ink} />
            <Text style={[s.small, s.bold, { color: ink }]}>{trend.change}</Text>
          </View>
          <Text style={s.meta}>{trend.since}</Text>
        </View>
      ) : null}
    </View>
  );
}

function Cell({ cell, strong, narrow }: { cell: CompareCell; strong?: boolean; narrow?: boolean }) {
  if (cell.trend) return <Trend trend={cell.trend} narrow={narrow} />;
  const ink = cell.tone ? TONE_INK[cell.tone] : L.navy;
  return (
    <View style={s.cellLine}>
      {cell.tone ? <Icon name={TONE_ICON[cell.tone]} size={20} color={ink} /> : null}
      <View style={s.shrink}>
        <Text style={[s.text, strong && cell.sub ? s.bold : null, { color: ink }]}>{cell.main}</Text>
        {cell.sub ? <Text style={s.meta}>{cell.sub}</Text> : null}
      </View>
    </View>
  );
}

function Label({ row }: { row: Pick<CompareRow, 'icon' | 'label' | 'sub'> }) {
  return (
    <View style={s.label}>
      <Icon name={row.icon} size={24} color={L.ink} />
      <View style={s.shrink}>
        <Text style={s.labelText}>{row.label}</Text>
        {row.sub ? <Text style={s.small}>{row.sub}</Text> : null}
      </View>
    </View>
  );
}

function SchoolHead({ school, board, live }: { school: CompareSchool; board: string; live?: CompareLive }) {
  return (
    <View style={s.school}>
      <View style={s.photo}>
        {school.photo ? <Image source={school.photo} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel={`${school.name} campus`} /> : <Icon name="building" size={40} color={Maple.blueLine} />}
      </View>
      <Tap label={`Open ${school.name}`} role="link" onPress={() => live?.onSchool?.(school)} hoverStyle={s.hover} style={s.nameTap}>
        <Text style={s.name}>{school.name}</Text>
      </Tap>
      <View style={s.place}>
        <View style={[s.tight, s.shrink]}>
          <Icon name="pin" size={16} color={L.ink} />
          <Text style={[s.small, s.shrink]}>{school.place}</Text>
        </View>
        {school.centre ? (
          <View style={s.badge}>
            <Icon name="tick" size={14} color={Maple.successText} />
            <Text style={s.badgeText}>{board} Centre</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

function Select({ school, live }: { school: CompareSchool; live?: CompareLive }) {
  return (
    <Button
      block
      label="Select Centre"
      accessibilityHint={`Starts your application through ${school.name}`}
      disabled={!!live && (!!school.problem || (live.selecting !== undefined && live.selecting !== school.id))}
      busy={live?.selecting === school.id}
      busyLabel="Starting…"
      onPress={() => live?.onSelect?.(school)}
    />
  );
}

function Summary({ page, narrow }: { page: ComparePage; narrow?: boolean }) {
  return (
    <View style={[s.summary, narrow && s.summaryNarrow]}>
      <Icon name="balance" size={40} color={L.ink} />
      <View style={s.shrink}>
        <Text style={narrow ? s.nameNarrow : s.name}>School Comparison</Text>
        <Text style={s.small}>{page.summary}</Text>
        {page.allVerified ? (
          <View style={[s.tight, s.verified]}>
            <Icon name="verified" size={18} color={Maple.success} />
            <Text style={s.small}>All centres verified</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** Why a school can't be selected: once for a reason they share, such as the application she already has. */
function Problems({ page, live }: Props) {
  const reasons = live ? [...new Set(page.schools.map((x) => x.problem).filter(Boolean))] : [];
  const { application } = page;
  return (
    <>
      {live?.error ? <ErrorText message={live.error} /> : null}
      {reasons.length ? (
        <View style={s.problems}>
          <Text style={[s.small, s.shrink]}>{reasons.join(' ')}</Text>
          {application ? (
            <Tap label="Open your application" onPress={() => live?.onApplication?.(application.id)} hoverStyle={s.hover}>
              <Text style={s.link}>Open your application</Text>
            </Tap>
          ) : null}
        </View>
      ) : null}
    </>
  );
}

function Head({ page, live, phone }: Props & { phone?: boolean }) {
  const titleType = usePageTitle();
  return (
    <View>
      <Crumbs live={live} here="Compare Schools" />
      <Text style={[s.title, phone && s.titlePhone, titleType]} {...PAGE_TITLE}>
        Compare Schools
      </Text>
      <Text style={s.body}>Compare accredited {page.choice.board} centres, facilities, performance and programmes to select the best learning centre.</Text>
    </View>
  );
}

const SELECT = { icon: 'target', label: 'Select Centre' } as const;

function Table({ page, live, narrow }: Props & { narrow?: boolean }) {
  const { board } = page.choice;
  return (
    <View style={s.panel}>
      <View style={s.tr}>
        <View style={s.th}>
          <Summary page={page} narrow={narrow} />
        </View>
        {page.schools.map((x) => (
          <View key={x.id} style={[s.td, s.tdHead]}>
            <SchoolHead school={x} board={board} live={live} />
          </View>
        ))}
      </View>
      {page.rows.map((row) => (
        <View key={row.key} style={[s.tr, s.topLine]}>
          <View style={s.th}>
            <Label row={row} />
          </View>
          {row.cells.map((cell, i) => (
            <View key={page.schools[i].id} style={s.td}>
              <Cell cell={cell} strong={row.strong} narrow={narrow} />
            </View>
          ))}
        </View>
      ))}
      <View style={[s.tr, s.topLine]}>
        <View style={s.th}>
          <Label row={SELECT} />
        </View>
        {page.schools.map((x) => (
          <View key={x.id} style={[s.td, s.tdSelect]}>
            <Select school={x} live={live} />
          </View>
        ))}
      </View>
    </View>
  );
}

export function CompareDesk({ page, live }: Props) {
  return (
    <Frame>
      <Head page={page} live={live} />
      <Table page={page} live={live} />
      <Problems page={page} live={live} />
    </Frame>
  );
}

export function ComparePhone({ page, live }: Props) {
  const { width } = useWindowDimensions();
  // A tablet has room for the table while its columns stay wide enough to read.
  if (width / (page.schools.length + 1) >= COLUMN) {
    return (
      <Frame phone>
        <Head page={page} live={live} phone />
        <Table page={page} live={live} narrow />
        <Problems page={page} live={live} />
      </Frame>
    );
  }
  return (
    <Frame phone>
      <Head page={page} live={live} phone />
      <View style={[s.panel, s.pad]}>
        <Summary page={page} />
      </View>
      {page.schools.map((x) => (
        <View key={x.id} style={[s.panel, s.pad]}>
          <SchoolHead school={x} board={page.choice.board} live={live} />
          <Select school={x} live={live} />
        </View>
      ))}
      <Problems page={page} live={live} />
      {page.rows.map((row) => (
        <View key={row.key} style={[s.panel, s.pad]}>
          <Label row={row} />
          {row.cells.map((cell, i) => (
            <View key={page.schools[i].id} style={[s.fact, s.topLine]}>
              <Text style={s.factSchool}>{page.schools[i].name}</Text>
              <Cell cell={cell} strong={row.strong} />
            </View>
          ))}
        </View>
      ))}
    </Frame>
  );
}

const s = StyleSheet.create({
  title: { ...TypeScale.displayTitle, color: L.navy },
  titlePhone: { ...TypeScale.pageTitle },
  body: { ...TypeScale.body, color: L.body },
  name: { ...TypeScale.sectionTitle, color: L.navy },
  text: { ...TypeScale.body, color: L.navy },
  small: { ...TypeScale.bodySecondary, color: L.navy },
  meta: { ...TypeScale.meta, color: L.body },
  link: { ...TypeScale.label, fontWeight: '700', color: Maple.blueText },
  bold: { fontWeight: '700' },
  hover: { backgroundColor: Maple.blueSelected },
  shrink: { flexShrink: 1, minWidth: 0 },
  tight: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  topLine: { borderTopWidth: 1, borderTopColor: Maple.border },
  panel: { backgroundColor: L.white, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.panel, overflow: 'hidden' },
  pad: { padding: Space.md, gap: Space.md },
  tr: { flexDirection: 'row' },
  th: { flex: 0.86, minWidth: 0, justifyContent: 'center', paddingHorizontal: Space.md, paddingVertical: Space.sm },
  td: { flex: 1, minWidth: 0, justifyContent: 'center', padding: Space.sm, paddingHorizontal: Space.md, borderLeftWidth: 1, borderLeftColor: Maple.border },
  tdHead: { justifyContent: 'flex-start', padding: Space.sm },
  tdSelect: { paddingVertical: Space.md },
  summary: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
  summaryNarrow: { flexDirection: 'column', gap: Space.sm },
  nameNarrow: { ...TypeScale.cardTitle, fontWeight: '700', color: L.navy },
  verified: { marginTop: Space.xs },
  school: { gap: Space.xs },
  photo: { height: 120, borderRadius: Radii.control, overflow: 'hidden', backgroundColor: Maple.blueSoft, alignItems: 'center', justifyContent: 'center' },
  nameTap: { alignSelf: 'flex-start', borderRadius: Radii.control },
  place: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Space.xs },
  badge: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, backgroundColor: Maple.successSoft, borderRadius: Radii.pill, paddingHorizontal: Space.sm, paddingVertical: Space.xs },
  badgeText: { ...TypeScale.meta, fontWeight: '700', color: Maple.successText },
  label: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  labelText: { ...TypeScale.body, fontWeight: '700', color: L.navy },
  cellLine: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  trend: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  trendNarrow: { gap: Space.xs, alignItems: 'flex-start' },
  chart: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', minWidth: 0, alignSelf: 'stretch', maxWidth: 340 },
  change: { backgroundColor: Maple.successSoft, borderRadius: Radii.control, paddingHorizontal: Space.sm, paddingVertical: Space.xs, alignItems: 'flex-end' },
  problems: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.sm },
  fact: { gap: Space.xs, paddingTop: Space.sm },
  factSchool: { ...TypeScale.meta, fontWeight: '600', color: L.body },
});
