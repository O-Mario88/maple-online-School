/**
 * The panel beside a book Maple holds: the book (cover, title, kind and pages), then Contents, Bookmarks
 * and Notes. Contents searches the book and lists its units, each opening to its chapters with their
 * pages; the unit being read opens by itself. Under them, Related Resources: other items in the book's
 * subject (video lessons, notes, worksheets) and past paper questions. A tap on anything turns to its page.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Tap } from '@/components/ui';
import { IconSize, Maple, Space } from '@/constants/maple';
import { Radius, Type } from '@/constants/theme';
import type { IconName } from '@/lib/icons';
import { useBookmarks, useBookNotes } from '@/lib/library/notes';

import { BookmarkList } from './LiveReaderParts';
import { LiveNotes } from './LiveNotes';
import type { LiveBook } from './live-book';
import { contentsTree, type ContentsUnit, MIN_SEARCH } from './reader-view';
import { BookSearch } from './ReaderTools';
import type { LiveReading } from './useLiveReading';

export type SideTab = 'contents' | 'bookmarks' | 'notes';

interface ReaderSideProps {
  b: LiveBook;
  reading: LiveReading;
  tab: SideTab;
  onTab: (tab: SideTab) => void;
  onGo: (page: number) => void;
  noteSeed?: { page: number; quote: string; seq: number } | null;
}

const count = (n: number | undefined) => (n ? ` (${n})` : '');

export function ReaderSide({ b, reading, tab, onTab, onGo, noteSeed = null }: ReaderSideProps) {
  const bookmarks = useBookmarks(b.id);
  const notes = useBookNotes(b.id);
  const tabs: { value: SideTab; label: string }[] = [
    { value: 'contents', label: 'Contents' },
    { value: 'bookmarks', label: `Bookmarks${count(bookmarks.data?.length)}` },
    { value: 'notes', label: `Notes${count(notes.data?.length)}` },
  ];
  return (
    <View style={styles.side}>
      <BookCard b={b} pages={reading.pages} />
      <View style={styles.tabs} accessibilityRole="tablist" accessibilityLabel="Book panel">
        {tabs.map((t) => (
          <Tap key={t.value} role="tab" style={[styles.tab, t.value === tab && styles.tabOn]} onPress={() => onTab(t.value)} label={t.label} selected={t.value === tab} hoverStyle={styles.hover}>
            <Text style={[Type.small, styles.tabText, t.value === tab && styles.tabTextOn]} numberOfLines={1}>
              {t.label}
            </Text>
          </Tap>
        ))}
      </View>
      {tab === 'contents' ? (
        <View style={styles.stack}>
          <BookSearch reading={reading} onGo={onGo} />
          {reading.search.trim().length >= MIN_SEARCH ? null : <ContentsTree reading={reading} onGo={onGo} />}
        </View>
      ) : null}
      {tab === 'bookmarks' ? <BookmarkList item={b.id} onGo={onGo} /> : null}
      {tab === 'notes' ? <LiveNotes item={b.id} page={reading.page} onGo={onGo} seed={noteSeed} /> : null}
      <Related b={b} />
    </View>
  );
}

/** The book: its cover, title, kind and length. */
function BookCard({ b, pages }: { b: LiveBook; pages: number }) {
  return (
    <View style={styles.card}>
      {b.cover ? (
        <Image source={b.cover} style={styles.cover} accessibilityLabel={`Cover of ${b.title}`} contentFit="cover" />
      ) : (
        <View style={[styles.cover, styles.coverIcon]}>
          <Icon name={b.icon} size={IconSize.section} color={Maple.blue} />
        </View>
      )}
      <View style={styles.flex}>
        <Text style={[Type.bodyStrong, styles.title]} numberOfLines={2}>
          {b.title}
        </Text>
        <Text style={[Type.caption, styles.muted]} numberOfLines={1}>
          {pages ? `${b.format}, ${pages} ${pages === 1 ? 'page' : 'pages'}` : b.format}
        </Text>
      </View>
    </View>
  );
}

/** The book's units, each opening to its numbered chapters; the unit being read is open. */
function ContentsTree({ reading, onGo }: { reading: LiveReading; onGo: (page: number) => void }) {
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const units = contentsTree(reading.contents);
  if (units.length === 0) return <Text style={[Type.small, styles.muted]}>This book has no contents list.</Text>;
  const page = reading.page;
  const reads = (u: ContentsUnit) => page >= u.page && page <= u.last;
  return (
    <View style={styles.tree}>
      {units.map((u) => {
        const open = toggled[u.number] ?? reads(u);
        const current = u.chapters.filter((c) => c.page <= page).at(-1);
        return (
          <View key={u.number} style={styles.unit}>
            <View style={styles.unitRow}>
              <Tap
                style={styles.unitToggle}
                onPress={() => setToggled((t) => ({ ...t, [u.number]: !open }))}
                label={`${open ? 'Close' : 'Open'} unit ${u.number}`}
                hoverStyle={styles.hover}
                disabled={u.chapters.length === 0}>
                <Icon name={open ? 'chevronDown' : 'chevronRight'} size={IconSize.inline} color={u.chapters.length ? Maple.secondary : Maple.faint} />
              </Tap>
              <Tap style={[styles.unitText, reads(u) && styles.on]} onPress={() => onGo(u.page)} label={`Unit ${u.number}: ${u.title}, page ${u.page}`} hoverStyle={styles.hover} selected={reads(u)}>
                <Text style={[Type.small, styles.unitTitle]}>{`Unit ${u.number}: ${u.title}`}</Text>
                <Text style={[Type.caption, styles.muted]}>{u.page}</Text>
              </Tap>
            </View>
            {open
              ? u.chapters.map((c) => {
                  const on = c === current && reads(u);
                  return (
                    <Tap key={c.number} style={[styles.chapter, on && styles.on]} onPress={() => onGo(c.page)} label={`${c.number} ${c.title}, page ${c.page}`} hoverStyle={styles.hover} selected={on}>
                      <Text style={[Type.caption, styles.number, on && styles.textOn]}>{c.number}</Text>
                      <Text style={[Type.small, styles.chapterTitle, on && styles.textOn]}>{c.title}</Text>
                      <Text style={[Type.caption, styles.muted]}>{c.page}</Text>
                    </Tap>
                  );
                })
              : null}
          </View>
        );
      })}
    </View>
  );
}

/** Other items in the book's subject, and past paper questions to practise on. */
function Related({ b }: { b: LiveBook }) {
  return (
    <View style={styles.related}>
      <Text style={[Type.bodyStrong, styles.title]} accessibilityRole="header">
        Related Resources
      </Text>
      {b.related.map((r) => (
        <RelatedRow key={r.id} icon={r.icon} title={r.title} meta={r.meta} onPress={() => router.push({ pathname: '/learn/library/[id]', params: { id: r.id } })} />
      ))}
      <RelatedRow icon="clipboard" title="Past Paper Questions" meta="Practise with real exam papers" onPress={() => router.push('/learn/past-papers')} />
    </View>
  );
}

function RelatedRow({ icon, title, meta, onPress }: { icon: IconName; title: string; meta: string; onPress: () => void }) {
  return (
    <Tap style={styles.relatedRow} onPress={onPress} role="link" label={`${title}, ${meta}`} hoverStyle={styles.hover}>
      <View style={styles.relatedIcon}>
        <Icon name={icon} size={IconSize.inline} color={Maple.blue} />
      </View>
      <View style={styles.flex}>
        <Text style={[Type.small, styles.title]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[Type.caption, styles.muted]} numberOfLines={1}>
          {meta}
        </Text>
      </View>
      <Icon name="chevronRight" size={IconSize.inline} color={Maple.secondary} />
    </Tap>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  title: { color: Maple.navy },
  muted: { color: Maple.secondary },
  hover: { backgroundColor: Maple.blueSoft },
  on: { backgroundColor: Maple.blueSelected },
  textOn: { color: Maple.blueText, fontWeight: '700' },
  side: { gap: Space.md },
  tabs: { flexDirection: 'row', gap: Space.xxs, padding: Space.xxs, borderRadius: Radius.md, backgroundColor: Maple.blueSoft },
  tab: { flexGrow: 1, flexShrink: 1, minHeight: 36, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Space.xs, borderRadius: Radius.sm },
  tabOn: { backgroundColor: Maple.surface },
  tabText: { fontWeight: '600', color: Maple.secondary },
  tabTextOn: { color: Maple.navy },
  stack: { gap: Space.sm },
  card: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  cover: { width: 56, height: 74, borderRadius: Radius.sm },
  coverIcon: { alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.blueSoft },
  tree: { gap: Space.xxs },
  unit: { gap: 2 },
  unitRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 2 },
  unitToggle: { width: 28, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.sm },
  unitText: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'baseline', gap: Space.xs, paddingVertical: 6, paddingHorizontal: Space.xs, borderRadius: Radius.sm },
  unitTitle: { flex: 1, minWidth: 0, fontWeight: '600', color: Maple.navy },
  chapter: { flexDirection: 'row', alignItems: 'baseline', gap: Space.xs, marginLeft: 30, paddingVertical: 6, paddingHorizontal: Space.xs, borderRadius: Radius.sm },
  number: { minWidth: 28, fontWeight: '700', color: Maple.blueText },
  chapterTitle: { flex: 1, minWidth: 0, color: Maple.body },
  related: { gap: Space.xs, paddingTop: Space.md, borderTopWidth: 1, borderColor: Maple.border },
  relatedRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, padding: Space.xs, borderRadius: Radius.sm },
  relatedIcon: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.sm, backgroundColor: Maple.blueSoft },
});
