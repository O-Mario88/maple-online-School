/**
 * The parts of Past Papers (/learn/past-papers) beside the list: the learner's own record (Your Past
 * Papers, Recent Practice and Your Progress, from GET /api/v1/learner/practice-record/), Explore More on
 * a phone, and the Study Tip on a desktop. Recent Practice and Your Progress wait for a first attempt;
 * Downloaded (Offline) waits for Premium's offline learning.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, IconButton, Tap } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';

import { attemptTitle, attemptWhen, type PastPaperRow, subjectIcon } from './past-papers';

export type PracticeRecord = components['schemas']['PracticeRecord'];
type Attempt = PracticeRecord['attempts'][number];

/** Recent Practice shows the latest few; Practice History lists them all. */
const RECENT = 2;
/** A score at or above this reads as a pass. */
const PASS_PERCENT = 50;
const TILE = 40;
const BAR = 8;
const TIP = 'Practice past papers under timed conditions to build exam confidence and improve your speed.';

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const openPaper = (id: number) => router.push({ pathname: '/learn/paper', params: { id: String(id) } });

interface RecordProps {
  record?: PracticeRecord;
  rows: readonly PastPaperRow[];
  savedOnly: boolean;
  onSavedOnly: () => void;
}

/** Your Past Papers, Recent Practice and Your Progress, with Practice History in a pop-up. */
export function PracticeRecordCards({ record, rows, savedOnly, onSavedOnly }: RecordProps) {
  const [history, setHistory] = useState(false);
  const saved = rows.filter((r) => r.saved).length;
  const attempts = record?.attempts ?? [];
  const percent = record?.progress.percent;
  return (
    <>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Your Past Papers</Text>
        <Entry icon="bookmark" title="Saved Papers" count={plural(saved, 'item')} selected={savedOnly} onPress={onSavedOnly} />
        {record ? <Entry icon="clock" title="Practice History" count={plural(record.sessions, 'session')} onPress={() => setHistory(true)} /> : null}
      </View>
      {attempts.length > 0 ? (
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={[styles.cardTitle, styles.grow]}>Recent Practice</Text>
            <Tap onPress={() => setHistory(true)} label="View all practice" style={styles.viewAll} hoverStyle={styles.hover}>
              <Text style={styles.viewAllText}>View All</Text>
            </Tap>
          </View>
          {attempts.slice(0, RECENT).map((a) => (
            <AttemptRow key={a.id} a={a} rows={rows} />
          ))}
        </View>
      ) : null}
      {record && percent != null ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Your Progress</Text>
          <Text style={styles.kpi}>{`${percent}%`}</Text>
          <Text style={styles.meta}>{`Past paper performance (last ${record.progress.papers})`}</Text>
          <View style={styles.track} accessibilityRole="progressbar" accessibilityLabel="Past paper performance" accessibilityValue={{ min: 0, max: 100, now: percent }}>
            <View style={[styles.fill, { width: `${percent}%` }]} />
          </View>
        </View>
      ) : null}
      <Sheet visible={history} title="Practice History" onClose={() => setHistory(false)}>
        {attempts.map((a) => (
          <AttemptRow key={a.id} a={a} rows={rows} onOpen={() => setHistory(false)} />
        ))}
      </Sheet>
    </>
  );
}

function Entry({ icon, title, count, selected, onPress }: { icon: IconName; title: string; count: string; selected?: boolean; onPress: () => void }) {
  return (
    <Tap onPress={onPress} selected={selected} style={[styles.entry, selected && styles.entryOn]} hoverStyle={styles.hover}>
      <View style={styles.tile}>
        <Icon name={icon} size={IconSize.standard} color={Maple.blue} />
      </View>
      <Text style={[styles.entryTitle, styles.grow]} numberOfLines={1}>
        {title}
      </Text>
      <Text style={styles.meta}>{count}</Text>
      <Icon name="chevronRight" size={IconSize.inline} color={Maple.secondary} />
    </Tap>
  );
}

function AttemptRow({ a, rows, onOpen }: { a: Attempt; rows: readonly PastPaperRow[]; onOpen?: () => void }) {
  const title = attemptTitle(a, rows);
  const state = a.completed ? 'Completed' : 'In progress';
  const subject = rows.find((r) => r.id === String(a.paper_id))?.subject ?? a.title;
  const when = attemptWhen(a.at);
  return (
    <Tap
      onPress={() => {
        onOpen?.();
        openPaper(a.paper_id);
      }}
      role="link"
      label={`${title}, ${state}, ${a.percent === null ? 'timed mock' : `${a.percent}%`}`}
      style={styles.attempt}
      hoverStyle={styles.hover}>
      <View style={styles.tile}>
        <Icon name={subjectIcon(subject)} size={IconSize.standard} color={Maple.blue} />
      </View>
      <View style={styles.grow}>
        <Text style={styles.entryTitle} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[styles.meta, a.completed ? styles.done : styles.going]}>{when ? `${state} • ${when}` : state}</Text>
      </View>
      {a.percent === null ? <Badge label="Mock" tone="neutral" /> : <Badge label={`${a.percent}%`} tone={a.percent >= PASS_PERCENT ? 'good' : 'warning'} />}
    </Tap>
  );
}

export type ExploreKey = 'subject' | 'year' | 'paper';
const EXPLORE: readonly { key: ExploreKey; label: string; icon: IconName; tint: string; ink: string }[] = [
  { key: 'subject', label: 'By Subject', icon: 'book', tint: Maple.blueSoft, ink: Maple.blue },
  { key: 'year', label: 'By Year', icon: 'calendar', tint: Maple.goldTint, ink: Maple.gold },
  { key: 'paper', label: 'By Paper', icon: 'doc', tint: Maple.successSoft, ink: Maple.success },
];

/** The phone's Explore More: each tile opens that filter's menu. */
export function ExploreMore({ onExplore }: { onExplore: (key: ExploreKey) => void }) {
  return (
    <View style={styles.explore}>
      <Text style={styles.cardTitle}>Explore More</Text>
      <View style={styles.exploreRow}>
        {EXPLORE.map((e) => (
          <Tap key={e.key} onPress={() => onExplore(e.key)} label={e.label} style={styles.exploreTile} hoverStyle={styles.hover}>
            <View style={[styles.tile, { backgroundColor: e.tint }]}>
              <Icon name={e.icon} size={IconSize.standard} color={e.ink} />
            </View>
            <Text style={styles.entryTitle}>{e.label}</Text>
          </Tap>
        ))}
      </View>
    </View>
  );
}

export function StudyTip({ onClose }: { onClose: () => void }) {
  return (
    <View style={styles.tip}>
      <View style={styles.cardHead}>
        <Icon name="bulb" size={IconSize.standard} color={Maple.gold} />
        <Text style={[styles.cardTitle, styles.grow]}>Study Tip</Text>
        <IconButton icon="close" label="Close the study tip" onPress={onClose} />
      </View>
      <Text style={styles.tipText}>{TIP}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: Space.xs, padding: Space.md, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  cardTitle: { ...TypeScale.cardTitle, color: Maple.navy },
  grow: { flex: 1, minWidth: 0 },
  hover: { backgroundColor: Maple.subtle },
  viewAll: { paddingHorizontal: Space.xs, paddingVertical: Space.xxs, borderRadius: Radii.control },
  viewAllText: { ...TypeScale.label, color: Maple.blueText },
  entry: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, padding: Space.xs, borderRadius: Radii.control },
  entryOn: { backgroundColor: Maple.blueSelected },
  entryTitle: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  tile: { width: TILE, height: TILE, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control, backgroundColor: Maple.blueSoft },
  meta: { ...TypeScale.meta, color: Maple.secondary },
  done: { color: Maple.successText },
  going: { color: Maple.warningText },
  attempt: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, padding: Space.xs, borderRadius: Radii.control },
  kpi: { ...TypeScale.kpi, color: Maple.navy },
  track: { height: BAR, overflow: 'hidden', borderRadius: Radii.pill, backgroundColor: Maple.subtle },
  fill: { height: BAR, borderRadius: Radii.pill, backgroundColor: Maple.success },
  explore: { gap: Space.sm },
  exploreRow: { flexDirection: 'row', gap: Space.sm },
  exploreTile: { flex: 1, alignItems: 'center', gap: Space.xs, paddingVertical: Space.md, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  tip: { gap: Space.xs, padding: Space.md, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.goldSoft, backgroundColor: Maple.goldTint },
  tipText: { ...TypeScale.bodySecondary, color: Maple.body },
});
