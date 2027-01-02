import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap, Type } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { HIDDEN, UNREAD } from '@/lib/hidden';
import type { IconName } from '@/lib/icons';
import type { ThreadSummary } from '@/lib/messages/queries';
import { categoryLabel, type Folder, folderCount, FOLDERS, isStarred, listDate, type Marks } from '@/lib/messages/view';

const FOLDER_ICON: Readonly<Record<Folder, IconName>> = {
  all: 'chat',
  unread: 'bell',
  starred: 'star',
  academic: 'cap',
  admissions: 'clipboard',
  events: 'calendar',
  announcements: 'megaphone',
  archived: 'folder',
};

const TOPIC_START_KEY: Folder = 'academic';
const ARCHIVE_KEY: Folder = 'archived';

/** Two initials in a compact circle. */
export function Monogram({
  name,
  size = 36,
  strong = false,
}: {
  name: string;
  size?: number;
  strong?: boolean;
}) {
  const letters = name
    .replace(/^(Mr|Mrs|Ms|Dr|Prof)\.?\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
  return (
    <View
      style={[
        styles.mono,
        strong && styles.monoStrong,
        { width: size, height: size, borderRadius: Radii.pill },
      ]}
      {...HIDDEN}>
      <Text style={[TypeScale.meta, styles.monoText, strong && styles.monoTextStrong]}>{letters || '?'}</Text>
    </View>
  );
}

interface RailProps {
  threads: readonly ThreadSummary[];
  folder: Folder;
  onFolder: (f: Folder) => void;
  marks: Marks;
  me: string;
  /** Single scrolling row above the list on narrow viewports. */
  horizontal?: boolean;
}

/** Compact folder rail: primary inbox folders, topic categories, and archive. */
export function FolderRail({ threads, folder, onFolder, marks, me, horizontal = false }: RailProps) {
  const items = FOLDERS.map((f) => {
    const on = f.key === folder;
    const count = folderCount(threads, f.key, marks, me);
    const needsDivider = !horizontal && (f.key === TOPIC_START_KEY || f.key === ARCHIVE_KEY);
    return (
      <View key={f.key}>
        {needsDivider ? <View style={styles.railDivider} /> : null}
        <Tap
          role="tab"
          selected={on}
          onPress={() => onFolder(f.key)}
          style={[styles.folder, horizontal && styles.folderRow, on && styles.folderOn]}>
          <Icon name={FOLDER_ICON[f.key]} size={15} color={on ? Maple.blue : Maple.muted} />
          <Text
            style={[TypeScale.label, styles.folderText, on ? styles.folderLabelOn : styles.folderLabelOff]}
            numberOfLines={1}>
            {f.label}
          </Text>
          {count > 0 ? (
            <View
              style={[
                styles.count,
                on ? styles.countOn : f.key === 'unread' ? styles.countUnread : styles.countDefault,
              ]}>
              <Text
                allowFontScaling={false}
                style={[
                  TypeScale.meta,
                  styles.countText,
                  { color: on ? Maple.white : f.key === 'unread' ? Maple.blue : Maple.muted },
                ]}>
                {count}
              </Text>
            </View>
          ) : null}
        </Tap>
      </View>
    );
  });

  if (horizontal) {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.railBar}
        contentContainerStyle={styles.railRow}
        accessibilityRole="tablist">
        {items}
      </ScrollView>
    );
  }
  return (
    <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.rail} accessibilityRole="tablist">
      {items}
    </ScrollView>
  );
}

interface ListProps {
  threads: readonly ThreadSummary[];
  folderLabel: string;
  query: string;
  onQuery: (q: string) => void;
  selected: number | null;
  onOpen: (id: number) => void;
  unread: (t: ThreadSummary) => boolean;
  marks: Marks;
  empty: string;
  now: Date;
  /** On phones the list grows with the page instead of scrolling on its own. */
  inline?: boolean;
}

/** Search field and conversation list rows. */
export function ConversationList({
  threads,
  folderLabel,
  query,
  onQuery,
  selected,
  onOpen,
  unread,
  marks,
  empty,
  now,
  inline = false,
}: ListProps) {
  const rows = threads.map((t) => (
    <Row
      key={t.id}
      t={t}
      on={t.id === selected}
      dot={unread(t)}
      starred={isStarred(t, marks)}
      onOpen={onOpen}
      now={now}
    />
  ));

  return (
    <View style={[styles.list, inline && styles.listInline]}>
      <View style={styles.listHeader}>
        <View style={styles.searchWrap}>
          <Icon name="search" size={14} color={Maple.muted} />
          <TextInput
            value={query}
            onChangeText={onQuery}
            placeholder="Search conversations..."
            placeholderTextColor={Maple.muted}
            accessibilityLabel="Search conversations"
            style={styles.searchInput}
          />
          {query ? (
            <Tap label="Clear search" onPress={() => onQuery('')}>
              <Icon name="close" size={13} color={Maple.muted} />
            </Tap>
          ) : null}
        </View>
        <View style={styles.listSubRow}>
          <Type role="meta">{folderLabel}</Type>
          <Type role="meta">
            {threads.length} {threads.length === 1 ? 'thread' : 'threads'}
          </Type>
        </View>
      </View>

      {threads.length === 0 ? (
        <View style={styles.emptyWrap}>
          <Type role="meta" style={styles.emptyText}>
            {empty}
          </Type>
        </View>
      ) : inline ? (
        <View style={styles.rows}>{rows}</View>
      ) : (
        <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={styles.flex} contentContainerStyle={styles.rows} showsVerticalScrollIndicator={false}>
          {rows}
        </ScrollView>
      )}
    </View>
  );
}

function Row({
  t,
  on,
  dot,
  starred,
  onOpen,
  now,
}: {
  t: ThreadSummary;
  on: boolean;
  dot: boolean;
  starred: boolean;
  onOpen: (id: number) => void;
  now: Date;
}) {
  const preview = t.last_body
    ? `${t.last_author ? `${t.last_author}: ` : ''}${t.last_body}`
    : `About ${t.student.name}`;
  const contextLine = t.class_name
    ? `${t.student.name} · ${t.class_name}`
    : `${t.student.name} · ${categoryLabel(t.category)}`;

  return (
    // Named by what it shows (WCAG 2.5.3): subject, date, learner, Unread, last message.
    <Tap
      selected={on}
      onPress={() => onOpen(t.id)}
      style={[styles.row, on && styles.rowOn]}>
      <Monogram name={t.student.name} size={36} strong={on} />
      <View style={styles.rowText}>
        <View style={styles.rowTop}>
          <Text
            style={[
              TypeScale.label,
              styles.subject,
              dot ? styles.subjectUnread : styles.subjectRead,
              on && styles.subjectOn,
            ]}
            numberOfLines={1}>
            {t.subject}
          </Text>
          <Text style={[TypeScale.meta, styles.rowDate]}>{listDate(t.last_message_at, now)}</Text>
        </View>
        <View style={styles.rowTop}>
          <Type role="meta" lines={1} style={styles.flexOne}>
            {contextLine}
          </Type>
          {starred ? <Icon name="star" size={11} color={Maple.warning} /> : null}
          {dot ? <View style={styles.dot} {...UNREAD} /> : null}
        </View>
        <Text
          style={[TypeScale.meta, { color: dot ? Maple.navy : Maple.secondary }]}
          numberOfLines={1}>
          {preview}
        </Text>
      </View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexOne: { flex: 1, minWidth: 0 },
  mono: { alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.blueSoft },
  monoStrong: { backgroundColor: Maple.blue },
  monoText: { color: Maple.navy },
  monoTextStrong: { color: Maple.white },

  rail: { gap: Space.xxs, paddingBottom: Space.sm },
  // Only as tall as its folders: a scroll view would otherwise grow to share the column's height with the list.
  railBar: { flexGrow: 0 },
  railRow: { gap: Space.xs, alignItems: 'center' },
  railDivider: {
    height: 1,
    backgroundColor: Maple.border,
    marginVertical: Space.xs,
  },
  folder: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.control,
  },
  folderRow: {
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  folderOn: {
    backgroundColor: Maple.blueSelected,
    borderColor: Maple.blueLine,
  },
  folderText: { flex: 1, minWidth: 0 },
  folderLabelOn: { color: Maple.blue, fontWeight: '600' },
  folderLabelOff: { color: Maple.navy, fontWeight: '500' },
  countText: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  subjectUnread: { color: Maple.navy, fontWeight: '700' },
  subjectRead: { color: Maple.navy, fontWeight: '600' },
  subjectOn: { color: Maple.blue },
  rowDate: { color: Maple.secondary, fontVariant: ['tabular-nums'] },
  count: {
    minWidth: 20,
    height: 18,
    paddingHorizontal: Space.xxs,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countDefault: { backgroundColor: Maple.canvas },
  countOn: { backgroundColor: Maple.blue },
  countUnread: { backgroundColor: Maple.blueSelected },

  list: { flex: 1, minWidth: 0, gap: Space.xs },
  listInline: { flex: 0 },
  listHeader: { gap: Space.xs },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    height: 34,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.canvas,
    borderWidth: 1,
    borderColor: Maple.border,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    color: Maple.navy,
    fontSize: TypeScale.meta.fontSize,
    alignSelf: 'stretch',
    paddingVertical: 0,
  },
  listSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Space.xxs,
  },

  rows: { gap: Space.xs, paddingBottom: Space.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    padding: Space.sm,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  rowOn: {
    backgroundColor: Maple.blueSelected,
    borderColor: Maple.blueLine,
  },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  subject: { flex: 1, minWidth: 0 },
  dot: { width: 7, height: 7, borderRadius: Radii.pill, backgroundColor: Maple.blue },

  emptyWrap: {
    paddingVertical: Space.xl,
    paddingHorizontal: Space.sm,
    alignItems: 'center',
  },
  emptyText: { textAlign: 'center' },
});
