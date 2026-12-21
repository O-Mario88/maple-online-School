/** The Lessons page's figures: the five totals, lessons held and missed by day or week, and how punctual everyone is. */
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Space, TypeScale } from '@/constants/maple';
import { Bar, Card, IconTile } from '@/features/portal/PortalParts';
import { BarChart } from '@/features/school/kit/Charts';
import { Legend } from '@/features/school/kit/AdminKit';

import type { Kpi, LessonsPage } from './lessons';

/** How much room the page has: a phone, a narrow window beside the menu, or a wide one. */
export type Room = 'phone' | 'narrow' | 'wide';

export function CardTitle({ title, line }: { title: string; line: string }) {
  return (
    <View style={s.title}>
      <Text style={s.heading} accessibilityRole="header">
        {title}
      </Text>
      <Text style={s.line}>{line}</Text>
    </View>
  );
}

export function LessonKpi({ k }: { k: Kpi }) {
  return (
    <Card style={s.kpi}>
      <View style={s.kpiHead}>
        <IconTile icon={k.icon} tone={k.tone} size={36} radius={10} />
        <Text style={s.kpiTitle}>{k.title}</Text>
      </View>
      <Text style={s.figure}>{k.value}</Text>
      <Text style={s.small}>{k.line}</Text>
    </Card>
  );
}

const CHART = 220;

export function HeldCard({ trend, by }: { trend: LessonsPage['trend']; by: string }) {
  return (
    <Card style={s.card}>
      <CardTitle title="Lessons held and missed" line={by} />
      {trend.empty ? (
        <Text style={s.line}>No lessons have been held or missed in these dates.</Text>
      ) : (
        <>
          <BarChart
            labels={trend.labels}
            series={[
              { name: 'Held', color: Maple.blue, values: trend.held },
              { name: 'Missed', color: Maple.error, values: trend.missed },
            ]}
            max={trend.max}
            ticks={4}
            height={CHART}
            mode="stacked"
          />
          <View style={s.legend}>
            <Legend color={Maple.blue} label="Held" />
            <Legend color={Maple.error} label="Missed" />
          </View>
        </>
      )}
    </Card>
  );
}

export function PunctualityCard({ gauges, now }: { gauges: LessonsPage['gauges']; now: LessonsPage['now'] }) {
  return (
    <Card style={s.card}>
      <CardTitle title="Punctuality and registers" line="On time is within 5 minutes of the start" />
      {gauges.map((g) => (
        <View key={g.label} style={s.gauge}>
          <View style={s.between}>
            <Text style={s.strong}>{g.label}</Text>
            <Text style={s.strong}>{g.value}</Text>
          </View>
          <Bar value={g.part ?? 0} color={Maple.blue} height={8} />
          <Text style={s.small}>{g.line}</Text>
        </View>
      ))}
      <View style={s.now}>
        {now.map((n) => (
          <View key={n.label} style={s.nowItem}>
            <Text style={s.count}>{n.value}</Text>
            <Text style={s.small}>{n.label}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  title: { flexShrink: 1, minWidth: 0 },
  heading: { ...TypeScale.cardTitle, color: Maple.navy },
  line: { ...TypeScale.bodySecondary, color: Maple.body },
  small: { ...TypeScale.meta, color: Maple.body },
  strong: { ...TypeScale.button, color: Maple.navy },
  figure: { ...TypeScale.kpi, color: Maple.navy },
  count: { ...TypeScale.cardTitle, color: Maple.navy },
  kpi: { flex: 1, padding: Space.md, gap: Space.xs },
  kpiHead: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 40 },
  kpiTitle: { ...TypeScale.button, color: Maple.navy, flex: 1 },
  card: { flex: 1, padding: Space.lg, gap: Space.md },
  legend: { flexDirection: 'row', gap: Space.lg },
  gauge: { gap: Space.xs },
  between: { flexDirection: 'row', justifyContent: 'space-between', gap: Space.sm },
  now: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm, paddingTop: Space.md, borderTopWidth: 1, borderTopColor: Maple.border },
  nowItem: { flexGrow: 1, flexBasis: 72, minWidth: 0 },
});
