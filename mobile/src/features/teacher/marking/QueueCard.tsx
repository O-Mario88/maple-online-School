/** The class's submissions: search, a filter, each learner with where their work stands and its score, ten to a page. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { SearchField, Tap } from '@/components/ui';
import { ControlHeight, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { Face, PageButton, PageCard } from '@/features/learner/activity/parts';

import { QUEUE_FILTERS, type QueueRow, statusOf } from './marking-page';
import { SelectBox, toneColor } from './marking-parts';
import type { MarkingPageState } from './useMarkingPage';

function Row({ row, open, onOpen }: { row: QueueRow; open: boolean; onOpen: () => void }) {
  const status = statusOf(row.status);
  const score = row.score === null ? 'no score yet' : `${row.score} out of ${row.max}`;
  return (
    <Tap onPress={onOpen} selected={open} label={`${row.name}, ${status.label}, ${score}`} style={[styles.row, open && styles.rowOn]} hoverStyle={styles.rowHover}>
      {open ? <View style={styles.mark} /> : null}
      <Face face={row.face} name={row.name} size={44} />
      <View style={[ui.grow, ui.stackTight]}>
        <Text style={ui.strong} numberOfLines={1}>
          {row.name}
        </Text>
        <Text style={[ui.quiet, styles.status, { color: toneColor(status.tone) }]} numberOfLines={1}>
          {status.label}
        </Text>
      </View>
      <Text style={styles.score}>{row.score === null ? '–' : `${row.score}/${row.max}`}</Text>
    </Tap>
  );
}

function PageBox({ label, says, on = false, disabled = false, onPress, icon }: { label?: string; says: string; on?: boolean; disabled?: boolean; onPress: () => void; icon?: 'chevronLeft' | 'chevronRight' }) {
  return (
    <Tap onPress={onPress} disabled={disabled} selected={on} label={says} style={[styles.pageBox, on && styles.pageBoxOn, disabled && styles.pageBoxOff]} hoverStyle={on ? undefined : styles.rowHover}>
      {icon ? <Icon name={icon} size={16} color={disabled ? Maple.disabledText : Maple.navy} /> : <Text style={[styles.pageText, on && styles.pageTextOn]}>{label}</Text>}
    </Tap>
  );
}

function Pager({ s }: { s: MarkingPageState }) {
  if (s.pages < 2) return null;
  return (
    <View style={styles.pager} accessibilityLabel="Pages of submissions">
      <PageBox icon="chevronLeft" says="Previous page" disabled={s.page === 1} onPress={() => s.setPage(s.page - 1)} />
      {Array.from({ length: s.pages }, (_, i) => i + 1).map((n) => (
        <PageBox key={n} label={String(n)} says={`Page ${n}`} on={n === s.page} onPress={() => s.setPage(n)} />
      ))}
      <PageBox icon="chevronRight" says="Next page" disabled={s.page === s.pages} onPress={() => s.setPage(s.page + 1)} />
    </View>
  );
}

interface QueueCardProps {
  readonly s: MarkingPageState;
  /** On a narrow screen the list starts folded to the open learner, so their work is not a long scroll away. */
  readonly folds?: boolean;
}

export function QueueCard({ s, folds = false }: QueueCardProps) {
  const [unfolded, setUnfolded] = useState(false);
  const openId = s.view.open?.row.id ?? null;
  const open = s.view.queue.find((row) => row.id === openId);
  if (folds && !unfolded) {
    return (
      <PageCard title="Submissions" icon="people" aside={<PageButton look="quiet" label="Show all" says="Show all submissions" onPress={() => setUnfolded(true)} />}>
        {open ? <Row row={open} open onOpen={() => setUnfolded(true)} /> : <Text style={ui.text}>No submission is open.</Text>}
      </PageCard>
    );
  }
  const pick = (id: string) => {
    s.actions.open(id);
    setUnfolded(false);
  };
  return (
    <PageCard title="Submissions" icon="people" aside={folds ? <PageButton look="quiet" label="Hide" says="Hide the list of submissions" onPress={() => setUnfolded(false)} /> : undefined}>
      <SearchField label="Search learners" value={s.search} onChangeText={s.setSearch} />
      <SelectBox label="Show" value={s.filter} options={QUEUE_FILTERS} onChange={s.setFilter} />
      <View>
        {s.shown.map((row, i) => (
          <View key={row.id} style={i > 0 && ui.line}>
            <Row row={row} open={row.id === openId} onOpen={() => pick(row.id)} />
          </View>
        ))}
        {s.found.length === 0 ? <Text style={[ui.text, styles.none]}>No submission matches.</Text> : null}
      </View>
      <Pager s={s} />
    </PageCard>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 64, paddingHorizontal: Space.xs, paddingVertical: Space.xs, borderRadius: Radii.control },
  rowOn: { backgroundColor: Maple.blueSelected },
  rowHover: { backgroundColor: Maple.blueSoft },
  mark: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3, borderTopLeftRadius: Radii.control, borderBottomLeftRadius: Radii.control, backgroundColor: Maple.navy },
  status: { fontWeight: '600' },
  score: { ...TypeScale.label, fontWeight: '700', color: Maple.navy },
  none: { paddingVertical: Space.lg, textAlign: 'center' },
  pager: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: Space.xxs, paddingTop: Space.xs },
  pageBox: { minWidth: ControlHeight.compact, height: ControlHeight.compact, paddingHorizontal: Space.xxs, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  pageBoxOn: { borderColor: Maple.navy, backgroundColor: Maple.navy },
  pageBoxOff: { borderColor: Maple.disabledBorder, backgroundColor: Maple.disabledSurface },
  pageText: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  pageTextOn: { color: Maple.white },
});
