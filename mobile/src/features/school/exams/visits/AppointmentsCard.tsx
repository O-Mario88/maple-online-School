/** Physical verification's appointments (Edwin's School Connect mockup 17): who comes on a day, and when. */
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, IconButton, Tap } from '@/components/ui';
import { Maple, Space, TypeScale } from '@/constants/maple';
import { Card, Pill } from '@/features/portal/PortalParts';

import type { VisitDayPage, VisitRow } from './examVisits';

interface CardProps {
  page: VisitDayPage;
  open: number | null;
  onOpen: (id: number) => void;
  onDay: (day: string) => void;
  onAddTimes: () => void;
  phone?: boolean;
}

function Row({ r, on, onPress }: { r: VisitRow; on: boolean; onPress: () => void }) {
  return (
    <Tap label={`${r.time}, ${r.name}, ${r.reference}, ${r.status.label}`} selected={on} onPress={onPress} style={[s.row, on && s.rowOn]} hoverStyle={on ? undefined : s.hover}>
      <Text style={s.time}>{r.time}</Text>
      <View style={s.fill}>
        <Text style={s.name}>{r.name}</Text>
        <Text style={s.small}>{r.reference}</Text>
      </View>
      <View>
        <Pill label={r.status.label} tone={r.status.tone} icon={r.status.icon} />
      </View>
    </Tap>
  );
}

export function AppointmentsCard({ page, open, onOpen, onDay, onAddTimes, phone }: CardProps) {
  return (
    <Card style={s.card}>
      <View style={s.head}>
        <View style={s.titleRow}>
          <Text style={[s.title, s.fill]} accessibilityRole="header">
            {page.heading}
          </Text>
          <View style={s.days}>
            <IconButton icon="chevronLeft" label="The day before with visits" disabled={!page.previous} onPress={() => onDay(page.previous ?? '')} />
            <IconButton icon="chevronRight" label="The next day with visits" disabled={!page.next} onPress={() => onDay(page.next ?? '')} />
          </View>
        </View>
        <View style={s.when}>
          <Icon name="calendar" size={18} color={Maple.body} />
          <Text style={s.line}>
            {page.date} · {page.count}
          </Text>
        </View>
      </View>
      <View style={s.list}>
        {page.rows.length === 0 ? <Text style={s.none}>{page.empty}</Text> : null}
        {page.rows.map((r) => (
          <Row key={r.id} r={r} on={!phone && r.id === open} onPress={() => onOpen(r.id)} />
        ))}
      </View>
      <View style={s.foot}>
        <Button label="Add visit times" icon="plus" variant="secondary" block onPress={onAddTimes} />
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  card: { paddingVertical: Space.md, paddingHorizontal: Space.sm },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  head: { paddingHorizontal: Space.sm, paddingBottom: Space.md, borderBottomWidth: 1, borderBottomColor: Maple.border },
  title: { ...TypeScale.sectionTitle, color: Maple.navy },
  when: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  line: { ...TypeScale.bodySecondary, color: Maple.body, flexShrink: 1 },
  days: { flexDirection: 'row' },
  list: { paddingTop: Space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 60, paddingVertical: Space.sm, paddingRight: Space.sm, paddingLeft: Space.sm, borderBottomWidth: 1, borderBottomColor: Maple.border, borderLeftWidth: 4, borderLeftColor: Maple.surface },
  rowOn: { backgroundColor: Maple.blueSelected, borderLeftColor: Maple.navy },
  hover: { backgroundColor: Maple.blueSoft },
  time: { ...TypeScale.button, color: Maple.navy, width: 44 },
  name: { ...TypeScale.button, color: Maple.navy },
  small: { ...TypeScale.bodySecondary, color: Maple.body },
  none: { ...TypeScale.bodySecondary, color: Maple.body, padding: Space.md },
  foot: { paddingTop: Space.md, paddingHorizontal: Space.sm },
});
