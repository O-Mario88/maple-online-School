/**
 * The library's left column, in the bookshop layout Edwin chose on 25 Dec 2026: grouped lists the learner browses by.
 * My library holds their shelves (all books, My Books, what their teachers set, past papers for their class, books to
 * read again) and their study collections; then the subjects, with a chosen subject's topics under it. The classes and
 * the resource type, language and publisher ticks wait behind More filters, so the column stays short (Edwin's review,
 * 30 Dec 2026). On a laptop it sits beside the books; on a phone it opens from Subjects and filters.
 */
import { router } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ControlHeight, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { useCanOpen } from '@/lib/access/use-role';
import { classChoices } from '@/lib/library/explore';
import type { ShelfBook } from '@/lib/library/hub';
import { filterBooks } from '@/lib/library/shelf';
import type { IconName } from '@/lib/icons';

import { ALL_CLASSES, type Hub, type ShelfState } from '../useShelf';
import { type CollectionsApi, StudyCollections } from './Collections';
import { MoreChoices } from './FilterSheet';

/** The width of the column beside the books on a laptop. */
export const BROWSE_COLUMN = 264;

/** Which of the learner's shelves the books come from; a collection by its id. */
export type ShelfView = { kind: 'all' } | { kind: 'saved' } | { kind: 'teacher' } | { kind: 'exams' } | { kind: 'finished' } | { kind: 'collection'; id: number };

export const ALL_BOOKS: ShelfView = { kind: 'all' };

type ShelfKind = 'saved' | 'teacher' | 'exams' | 'finished';

export const SHELF_NAMES: Readonly<Record<ShelfKind, string>> = {
  saved: 'My Books',
  teacher: 'Set by your teachers',
  exams: 'Past papers for your class',
  finished: 'Read again',
};

/** The learner's shelves, each with the books on it, for the column's counts and the page's results. */
export type Shelves = Readonly<Record<ShelfKind, readonly ShelfBook[]>>;

interface RowProps {
  label: string;
  on: boolean;
  onPress: () => void;
  count?: number;
  icon?: IconName;
  /** A topic under its subject. */
  nested?: boolean;
}

function Row({ label, on, onPress, count, icon, nested = false }: RowProps) {
  return (
    <Pressable
      onPress={onPress}
      style={({ hovered }: { hovered?: boolean }) => [styles.row, nested && styles.nested, hovered && !on && styles.rowHover, on && styles.rowOn]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityValue={count === undefined ? undefined : { text: `${count} ${count === 1 ? 'book' : 'books'}` }}
      accessibilityState={{ selected: on }}>
      {icon ? <Icon name={icon} size={16} color={on ? Maple.navy : Maple.secondary} /> : null}
      <Text style={[styles.rowText, nested && styles.nestedText, on && styles.rowTextOn]} numberOfLines={1}>
        {label}
      </Text>
      {count === undefined ? null : <Text style={[styles.count, on && styles.rowTextOn]}>{count.toLocaleString('en-US')}</Text>}
    </Pressable>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Text style={styles.groupTitle} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

interface BrowseColumnProps {
  hub: Hub;
  s: ShelfState;
  view: ShelfView;
  onView: (v: ShelfView) => void;
  shelves: Shelves;
  collections?: CollectionsApi;
  /** The search, first in the column on a laptop; a phone has it above the books. */
  search?: ReactNode;
}

const SHELF_ICONS: Readonly<Record<ShelfKind, IconName>> = { saved: 'heart', teacher: 'clipboard', exams: 'target', finished: 'check' };
const SHELF_ORDER: readonly ShelfKind[] = ['saved', 'teacher', 'exams', 'finished'];

export function BrowseColumn({ hub, s, view, onView, shelves, collections, search }: BrowseColumnProps) {
  const inClass = filterBooks(hub.books, { level: s.level });
  const subjects = hub.subjects.map((x) => ({ name: x.name, count: inClass.filter((b) => b.subject === x.name).length })).filter((x) => x.count > 0);
  const classes = classChoices(hub.levels, hub.ownLevels);
  // My Books is always offered; the other shelves only when something is on them.
  const offered = SHELF_ORDER.filter((kind) => kind === 'saved' || shelves[kind].length > 0);
  const [more, setMore] = useState(false);
  const mayOpen = useCanOpen();
  return (
    <View style={styles.column}>
      {search}
      <Group title="My library">
        <Row label="All books" icon="library" on={view.kind === 'all'} onPress={() => onView(ALL_BOOKS)} />
        {offered.map((kind) => (
          <Row key={kind} label={SHELF_NAMES[kind]} icon={SHELF_ICONS[kind]} count={shelves[kind].length} on={view.kind === kind} onPress={() => onView(view.kind === kind ? ALL_BOOKS : { kind })} />
        ))}
        {/* Past papers are the learner's pages: a role that can't open them isn't offered the link. */}
        {mayOpen('/learn/past-papers') ? (
          <Pressable onPress={() => router.push('/learn/past-papers')} accessibilityRole="link" accessibilityLabel="All past papers" style={styles.link}>
            <Text style={styles.linkText}>All past papers</Text>
            <Icon name="arrowRight" size={13} color={Maple.blue} />
          </Pressable>
        ) : null}
      </Group>
      {collections ? (
        <View style={styles.group}>
          <StudyCollections api={collections} open={view.kind === 'collection' ? view.id : undefined} onOpen={(id) => onView({ kind: 'collection', id })} />
        </View>
      ) : null}
      <Group title="Subjects">
        <Row label="All subjects" on={!s.subject} onPress={() => s.chooseSubject(undefined)} />
        {subjects.map((x) => (
          <View key={x.name}>
            <Row label={x.name} count={x.count} on={s.subject === x.name} onPress={() => s.setSubject(x.name)} />
            {s.subject === x.name ? s.topics.map((t) => <Row key={t} label={t} nested on={s.topic === t} onPress={() => s.setTopic(t)} />) : null}
          </View>
        ))}
      </Group>
      <Pressable
        onPress={() => setMore((open) => !open)}
        style={({ hovered }: { hovered?: boolean }) => [styles.more, hovered && styles.rowHover]}
        accessibilityRole="button"
        accessibilityLabel="More filters"
        accessibilityState={{ expanded: more }}>
        <Icon name="sliders" size={15} color={Maple.navy} />
        <Text style={styles.moreText}>More filters</Text>
        <Icon name={more ? 'chevronUp' : 'chevronDown'} size={15} color={Maple.secondary} />
      </Pressable>
      {more && classes.length > 1 ? (
        <Group title="Class">
          <Row label="All classes" on={s.level === ALL_CLASSES} onPress={() => s.setLevel(ALL_CLASSES)} />
          {classes.map((lv) => (
            <Row key={lv} label={lv} on={s.level === lv} onPress={() => s.setLevel(lv)} />
          ))}
        </Group>
      ) : null}
      {more ? (
        <View style={styles.group}>
          <MoreChoices hub={hub} s={s} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  column: { gap: Space.md },
  group: { gap: 2, paddingTop: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
  groupTitle: { ...TypeScale.label, marginBottom: 4, paddingHorizontal: Space.xs, fontWeight: '700', color: Maple.navy },
  row: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingHorizontal: Space.xs, borderRadius: Radii.control },
  rowHover: { backgroundColor: Maple.subtle },
  rowOn: { backgroundColor: Maple.blueSelected },
  nested: { minHeight: 34, marginLeft: Space.md, paddingLeft: Space.sm, borderLeftWidth: 2, borderLeftColor: Maple.border, borderRadius: 0, borderTopRightRadius: Radii.control, borderBottomRightRadius: Radii.control },
  rowText: { ...TypeScale.bodySecondary, flex: 1, color: Maple.body },
  nestedText: { ...TypeScale.meta },
  rowTextOn: { fontWeight: '700', color: Maple.navy },
  count: { ...TypeScale.meta, color: Maple.secondary, fontVariant: ['tabular-nums'] },
  more: { minHeight: ControlHeight.standard, flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingHorizontal: Space.xs, borderRadius: Radii.control, borderTopWidth: 1, borderTopColor: Maple.border },
  moreText: { ...TypeScale.label, flex: 1, fontWeight: '700', color: Maple.navy },
  link: { minHeight: ControlHeight.compact, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: Space.xs },
  linkText: { ...TypeScale.meta, fontWeight: '600', color: Maple.blue },
});
