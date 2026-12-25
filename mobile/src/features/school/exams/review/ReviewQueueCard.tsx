/** Application review's filters and queue (Edwin's School Connect mockup 16). */
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Choice } from '@/features/learner/exams/Choice';
import { Card, Pill } from '@/features/portal/PortalParts';

import { type Category, CATEGORY_OPTIONS, pageNumbers, QUEUE_OPTIONS, type QueueName, type QueuePage, type QueueRow } from './examReview';

export interface ReviewFilters {
  exam?: string;
  year?: number;
  category: Category;
  queue: QueueName;
  page: number;
}

interface FilterProps {
  page: QueuePage;
  filters: ReviewFilters;
  onFilter: (f: Partial<ReviewFilters>) => void;
  onRefresh: () => Promise<void>;
  phone?: boolean;
}

export function FilterBar({ page, filters, onFilter, onRefresh, phone }: FilterProps) {
  return (
    <Card style={[s.filters, phone && s.filtersPhone]}>
      <Choice label="Exam" value={page.exam} options={page.examOptions} onChange={(exam) => onFilter({ exam, year: undefined })} small phone={phone} />
      <Choice label="Registration cycle" value={page.year || undefined} options={page.yearOptions} onChange={(year) => onFilter({ exam: page.exam, year })} small phone={phone} />
      <Choice label="Candidate type" value={filters.category} options={CATEGORY_OPTIONS} onChange={(category) => onFilter({ category })} small phone={phone} />
      <View style={phone ? undefined : s.wide}>
        <Choice label="Status" value={filters.queue} options={QUEUE_OPTIONS} onChange={(queue) => onFilter({ queue })} small phone={phone} />
      </View>
      <Button label="Refresh queue" icon="sync" size="large" block={phone} busyLabel="Refreshing" onPress={onRefresh} />
    </Card>
  );
}

/** A panel's navy heading. */
export function PanelHead({ title, right }: { title: string; right?: string }) {
  return (
    <View style={s.head}>
      <Text style={s.title} accessibilityRole="header">
        {title}
      </Text>
      {right ? <Text style={s.chip}>{right}</Text> : null}
    </View>
  );
}

function Row({ r, on, phone, onPress }: { r: QueueRow; on: boolean; phone?: boolean; onPress: () => void }) {
  const text = [s.cell, on && s.cellOn];
  const pill = <Pill label={r.status.label} tone={r.status.tone} />;
  return (
    <Tap label={`${r.reference}, ${r.name}, ${r.status.label}, submitted ${r.submitted}`} selected={on} onPress={onPress} style={[s.tr, s.line, on && s.rowOn]} hoverStyle={s.hover}>
      {phone ? (
        <>
          <View style={s.fill}>
            <Text style={s.cellOn}>{r.name}</Text>
            <Text style={s.small}>{r.reference}</Text>
            <Text style={s.small}>{r.submitted}</Text>
          </View>
          <View>{pill}</View>
          <Icon name="chevronRight" size={18} color={Maple.muted} />
        </>
      ) : (
        <>
          <Text style={[text, s.colRef]}>{r.reference}</Text>
          <Text style={[text, s.colName]}>{r.name}</Text>
          <Text style={[text, s.colSchool]}>{r.school}</Text>
          <View style={s.colStatus}>{pill}</View>
          <Text style={[text, s.colWhen]}>{r.submitted}</Text>
        </>
      )}
    </Tap>
  );
}

function Pages({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  return (
    <View style={s.pages}>
      <Tap label="Previous page" onPress={() => onPage(page - 1)} disabled={page <= 1} style={[s.pageBtn, page <= 1 && s.off]} hoverStyle={s.hover}>
        <Icon name="chevronLeft" size={18} color={Maple.navy} />
      </Tap>
      {pageNumbers(page, pages).map((p) => (
        <Tap key={p} label={`Page ${p}`} selected={p === page} onPress={() => onPage(p)} style={[s.pageBtn, p === page && s.pageOn]} hoverStyle={p === page ? undefined : s.hover}>
          <Text style={[s.pageText, p === page && s.pageTextOn]}>{p}</Text>
        </Tap>
      ))}
      <Tap label="Next page" onPress={() => onPage(page + 1)} disabled={page >= pages} style={[s.pageBtn, page >= pages && s.off]} hoverStyle={s.hover}>
        <Icon name="chevronRight" size={18} color={Maple.navy} />
      </Tap>
    </View>
  );
}

export function QueueCard({ page, open, onOpen, onPage, phone }: { page: QueuePage; open: number | null; onOpen: (id: number) => void; onPage: (p: number) => void; phone?: boolean }) {
  return (
    <Card style={s.card}>
      <PanelHead title={page.heading} right={page.inQueue} />
      <View style={s.table}>
        {phone ? null : (
          <View style={[s.tr, s.th]}>
            <Text style={[s.thText, s.colRef]}>Ref no.</Text>
            <Text style={[s.thText, s.colName]}>Candidate name</Text>
            <Text style={[s.thText, s.colSchool]}>Centre of entry (school)</Text>
            <Text style={[s.thText, s.colStatus]}>Status</Text>
            <Text style={[s.thText, s.colWhen]}>Submitted</Text>
          </View>
        )}
        {page.rows.length === 0 ? <Text style={s.none}>{page.empty}</Text> : null}
        {page.rows.map((r) => (
          <Row key={r.id} r={r} on={r.id === open} phone={phone} onPress={() => onOpen(r.id)} />
        ))}
      </View>
      {page.rows.length > 0 || page.page > 1 ? (
        <View style={[s.foot, phone && s.footPhone]}>
          <Text style={s.range}>{page.range}</Text>
          <Pages page={page.page} pages={page.pages} onPage={onPage} />
        </View>
      ) : null}
    </Card>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  wide: { flex: 1.4, minWidth: 0 },
  filters: { flexDirection: 'row', alignItems: 'flex-end', gap: Space.lg, padding: Space.lg },
  filtersPhone: { flexDirection: 'column', alignItems: 'stretch', gap: Space.md, padding: Space.md },
  card: { padding: Space.sm, gap: Space.sm },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.md, minHeight: 48, paddingHorizontal: Space.md, paddingVertical: Space.sm, borderRadius: Radii.control, backgroundColor: Maple.navy },
  title: { ...TypeScale.cardTitle, color: Maple.white, flexShrink: 1 },
  chip: { ...TypeScale.label, flexShrink: 0, color: Maple.navy, backgroundColor: Maple.blueSelected, paddingHorizontal: Space.sm, paddingVertical: Space.xs, borderRadius: Radii.control, overflow: 'hidden' },
  table: { borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control, overflow: 'hidden' },
  tr: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 48, paddingHorizontal: Space.md, paddingVertical: Space.sm },
  th: { backgroundColor: Maple.blueSoft },
  thText: { ...TypeScale.label, color: Maple.navy },
  line: { borderTopWidth: 1, borderTopColor: Maple.border, borderLeftWidth: 4, borderLeftColor: Maple.surface, paddingLeft: Space.sm },
  rowOn: { backgroundColor: Maple.blueSelected, borderLeftColor: Maple.blue },
  hover: { backgroundColor: Maple.blueSoft },
  cell: { ...TypeScale.bodySecondary, color: Maple.navy },
  cellOn: { ...TypeScale.button, color: Maple.navy },
  small: { ...TypeScale.meta, color: Maple.body },
  none: { ...TypeScale.bodySecondary, color: Maple.body, padding: Space.lg },
  colRef: { width: 70 },
  colName: { flex: 1, minWidth: 0 },
  colSchool: { flex: 1.25, minWidth: 0 },
  colStatus: { width: 132, alignItems: 'flex-start' },
  colWhen: { width: 86 },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.md, padding: Space.sm },
  footPhone: { flexDirection: 'column', alignItems: 'center' },
  range: { ...TypeScale.meta, color: Maple.body },
  pages: { flexDirection: 'row', gap: Space.sm },
  pageBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Maple.borderStrong, borderRadius: Radii.control },
  pageOn: { backgroundColor: Maple.blue, borderColor: Maple.blue },
  off: { opacity: 0.4 },
  pageText: { ...TypeScale.button, color: Maple.navy },
  pageTextOn: { color: Maple.white },
});
