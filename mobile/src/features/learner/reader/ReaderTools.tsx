/**
 * The reader's tools for a book Maple holds: the rail beside the pages (Search, Highlight, Add Note,
 * Bookmark, Dictionary, Read Aloud, Save Offline, Share) and the panel each opens. There is no Print and
 * no Download: a book leaves Maple only as Save Offline (Premium, locked to the learner's device, renewed
 * by them every seven days), and it is shared only as its link in Maple. The dictionary is the open
 * English Wiktionary (dictionaryapi.dev); students never use AI, so there is no AI tool here.
 */
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, Share, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, IconButton, SearchField, Segmented, Tap } from '@/components/ui';
import { IconSize, Maple, Reader, Space } from '@/constants/maple';
import { Radius, Type } from '@/constants/theme';
import type { IconName } from '@/lib/icons';
import type { LibraryHighlight } from '@/lib/library/notes';
import { useOfflineStatus } from '@/lib/library/queries';
import { toast } from '@/lib/toast';

import { usePageBookmark } from './LiveReaderParts';
import { LiveNotes } from './LiveNotes';
import type { LiveBook } from './live-book';
import { ZOOM } from './pdf-book';
import type { Appearance } from './pdf-pages-props';
import { definitionsFrom, type Definitions, lookupWord, MIN_SEARCH, shareLink } from './reader-view';
import type { LiveReading } from './useLiveReading';

export type ToolId = 'search' | 'highlight' | 'note' | 'dictionary' | 'appearance' | 'offline' | 'share';

export const TOOL_TITLES: Record<ToolId, string> = {
  search: 'Search in this book',
  highlight: 'Highlights',
  note: 'Notes',
  dictionary: 'Dictionary',
  appearance: 'Appearance',
  offline: 'Save Offline',
  share: 'Share',
};

/** The open English dictionary (Wiktionary's words, served free by dictionaryapi.dev). */
const DICTIONARY = 'https://api.dictionaryapi.dev/api/v2/entries/en/';
const NOT_FOUND = 404;

/** The book's own page in Maple, or null where Maple's address isn't known (an app build without EXPO_PUBLIC_SITE_URL). */
export function bookLink(id: string): string | null {
  const origin = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : (process.env.EXPO_PUBLIC_SITE_URL ?? '');
  return shareLink(origin, id);
}

/** Whether Save Offline shows: Maple has it on, and this is the web (the apps save books once their locked copy is built). */
export function useSaveOffline(): boolean {
  const status = useOfflineStatus();
  return status.data?.enabled === true && Platform.OS === 'web';
}

interface RailButtonProps {
  icon: IconName;
  label: string;
  onPress: () => void;
  on?: boolean;
  disabled?: boolean;
}

/** A tool on the rail: its icon over its name. */
export function RailButton({ icon, label, onPress, on = false, disabled = false }: RailButtonProps) {
  return (
    <Tap style={[styles.railBtn, on && styles.railOn]} onPress={onPress} label={label} selected={on} disabled={disabled} hoverStyle={styles.railHover}>
      <Icon name={icon} size={IconSize.standard} color={disabled ? Maple.disabledText : on ? Maple.blue : Maple.body} />
      <Text style={[Type.caption, styles.railText, on && styles.railTextOn]} numberOfLines={2}>
        {label}
      </Text>
    </Tap>
  );
}

interface ToolRailProps {
  b: LiveBook;
  reading: LiveReading;
  open: ToolId | null;
  onOpen: (tool: ToolId) => void;
  onHide: () => void;
}

/** The reading tools down the right of the pages. */
export function ToolRail({ b, reading, open, onOpen, onHide }: ToolRailProps) {
  const mark = usePageBookmark(b.id, reading.page);
  const offline = useSaveOffline();
  const link = bookLink(b.id);
  return (
    <View style={styles.rail} accessibilityRole="toolbar" accessibilityLabel="Reading tools">
      <RailButton icon="search" label="Search" on={open === 'search'} onPress={() => onOpen('search')} />
      <RailButton icon="highlighter" label="Highlight" on={open === 'highlight'} onPress={() => onOpen('highlight')} />
      <RailButton icon="notes" label="Add Note" on={open === 'note'} onPress={() => onOpen('note')} />
      <RailButton icon={mark.on ? 'bookmarkOn' : 'bookmark'} label="Bookmark" on={mark.on} onPress={mark.toggle} disabled={mark.busy || reading.pages === 0} />
      <RailButton icon="dictionary" label="Dictionary" on={open === 'dictionary'} onPress={() => onOpen('dictionary')} />
      {reading.speech ? <RailButton icon={reading.readAloud ? 'stop' : 'volume'} label={reading.readAloud ? 'Stop Reading' : 'Read Aloud'} on={reading.readAloud} onPress={() => reading.setReadAloud(!reading.readAloud)} /> : null}
      {offline ? <RailButton icon="saveOffline" label="Save Offline" on={open === 'offline'} onPress={() => onOpen('offline')} /> : null}
      {link ? <RailButton icon="share" label="Share" on={open === 'share'} onPress={() => onOpen('share')} /> : null}
      <View style={styles.flex} />
      <RailButton icon="panelRightClose" label="Hide tools" onPress={onHide} />
    </View>
  );
}

interface ToolProps {
  tool: ToolId;
  b: LiveBook;
  reading: LiveReading;
  /** A word to look up, from words selected on a page; seq tells one request from the last. */
  word: { word: string; seq: number } | null;
  noteSeed: { page: number; quote: string; seq: number } | null;
  onGo: (page: number) => void;
}

/** The panel a tool opens, over the edge of the pages. */
export function ToolPanel({ onClose, ...props }: ToolProps & { onClose: () => void }) {
  const title = TOOL_TITLES[props.tool];
  return (
    <View style={styles.panel}>
      <View style={styles.panelHead}>
        <Text style={[Type.heading, styles.title, styles.flex]} accessibilityRole="header">
          {title}
        </Text>
        <IconButton icon="close" label={`Close ${title}`} onPress={onClose} />
      </View>
      <ScrollView automaticallyAdjustKeyboardInsets style={styles.flex} contentContainerStyle={styles.panelBody} keyboardShouldPersistTaps="handled">
        <ToolBody {...props} />
      </ScrollView>
    </View>
  );
}

/** What a tool shows, in a panel beside the pages or a sheet on a phone. */
export function ToolBody({ tool, b, reading, word, noteSeed, onGo }: ToolProps) {
  switch (tool) {
    case 'search':
      return <BookSearch reading={reading} onGo={onGo} />;
    case 'highlight':
      return <HighlightList reading={reading} onGo={onGo} />;
    case 'note':
      return <LiveNotes item={b.id} page={reading.page} onGo={onGo} seed={noteSeed} />;
    case 'dictionary':
      return <Dictionary key={word?.seq ?? 0} initial={word?.word ?? ''} />;
    case 'appearance':
      return <AppearanceTool reading={reading} />;
    case 'offline':
      return <OfflineTool />;
    case 'share':
      return <ShareTool b={b} />;
  }
}

const matches = (n: number) => `${n} ${n === 1 ? 'match' : 'matches'}`;

/** Search the whole book: the pages with the words, how often, and the words in context. */
export function BookSearch({ reading, onGo }: { reading: LiveReading; onGo: (page: number) => void }) {
  const q = reading.search.trim();
  const hits = reading.hits;
  return (
    <View style={styles.stack}>
      <SearchField label="Search in this book" placeholder="Search in this book…" value={reading.search} onChangeText={reading.setSearch} />
      {q.length < MIN_SEARCH ? null : hits === null ? (
        <View style={styles.row} accessibilityLiveRegion="polite">
          <ActivityIndicator color={Maple.blue} />
          <Text style={[Type.small, styles.muted]}>Searching the book…</Text>
        </View>
      ) : hits.length === 0 ? (
        <Text style={[Type.small, styles.muted]} accessibilityLiveRegion="polite">
          {`No pages have “${q}”.`}
        </Text>
      ) : (
        <View style={styles.list}>
          <Text style={[Type.caption, styles.muted]} accessibilityLiveRegion="polite">
            {`${hits.length} ${hits.length === 1 ? 'page' : 'pages'}`}
          </Text>
          {hits.map((h) => (
            <Tap key={h.page} style={styles.hit} hoverStyle={styles.hover} onPress={() => onGo(h.page)} label={`Page ${h.page}, ${matches(h.count)}: ${h.snippet}`}>
              <Text style={[Type.caption, styles.link]}>{`Page ${h.page}  •  ${matches(h.count)}`}</Text>
              <Text style={[Type.small, styles.body]} numberOfLines={2}>
                {h.snippet}
              </Text>
            </Tap>
          ))}
        </View>
      )}
    </View>
  );
}

const COLOR_WORD: Record<LibraryHighlight['color'], string> = { yellow: 'Yellow', green: 'Green', blue: 'Blue' };

/** How to highlight, and the learner's highlights by page; a tap turns to one. */
export function HighlightList({ reading, onGo }: { reading: LiveReading; onGo: (page: number) => void }) {
  const list = reading.highlights;
  return (
    <View style={styles.stack}>
      <Text style={[Type.small, styles.body]}>Select words on a page, then choose a colour. Only you see your highlights, on every device you sign in on.</Text>
      {list.length === 0 ? (
        <Text style={[Type.small, styles.muted]}>No highlights yet.</Text>
      ) : (
        <View style={styles.list}>
          {list.map((h) => (
            <View key={h.id} style={styles.mark}>
              <View style={[styles.swatch, { backgroundColor: Reader.swatch[h.color] }]} accessible accessibilityLabel={COLOR_WORD[h.color]} />
              <Tap style={styles.markText} hoverStyle={styles.hover} onPress={() => onGo(h.page)} label={`Go to page ${h.page}: ${h.quote}`}>
                <Text style={[Type.caption, styles.link]}>{`Page ${h.page}`}</Text>
                <Text style={[Type.small, styles.body]} numberOfLines={3}>
                  {h.quote}
                </Text>
              </Tap>
              <IconButton icon="trash" label={`Remove highlight on page ${h.page}`} onPress={() => reading.removeHighlight(h.id)} />
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

async function define(word: string): Promise<Definitions | null> {
  const res = await fetch(`${DICTIONARY}${encodeURIComponent(word)}`).catch(() => null);
  if (res?.status === NOT_FOUND) return null;
  if (!res?.ok) throw new Error('The dictionary couldn’t be reached. Check your connection and try again.');
  return definitionsFrom(await res.json());
}

/** Look up one English word: its sound, and its meanings by part of speech with an example. */
export function Dictionary({ initial }: { initial: string }) {
  const [text, setText] = useState(initial);
  const [word, setWord] = useState<string | null>(lookupWord(initial));
  const [unclear, setUnclear] = useState(false);
  const found = useQuery({ queryKey: ['dictionary', word], queryFn: () => define(word ?? ''), enabled: word !== null, staleTime: Infinity, retry: 1 });
  const look = () => {
    const w = lookupWord(text);
    setUnclear(w === null);
    setWord(w);
  };
  const entry = found.data;
  return (
    <View style={styles.stack}>
      <View style={styles.row}>
        <View style={styles.flex}>
          <SearchField label="Look up a word" placeholder="Type a word…" value={text} onChangeText={setText} onSubmitEditing={look} autoCapitalize="none" />
        </View>
        <Button label="Look up" compact onPress={look} />
      </View>
      {unclear ? <Text style={[Type.small, styles.muted]}>Type one word to look up, or select one on the page and choose Define.</Text> : null}
      {word === null ? null : found.isPending ? (
        <ActivityIndicator color={Maple.blue} accessibilityLabel="Looking up the word" />
      ) : found.error ? (
        <Text style={[Type.small, styles.error]}>{found.error.message}</Text>
      ) : !entry ? (
        <Text style={[Type.small, styles.muted]}>{`No meaning found for “${word}”.`}</Text>
      ) : (
        <View style={styles.stack} accessibilityLiveRegion="polite">
          <View>
            <Text style={[Type.title, styles.title]}>{entry.word}</Text>
            {entry.phonetic ? <Text style={[Type.small, styles.muted]}>{entry.phonetic}</Text> : null}
          </View>
          {entry.senses.map((s, i) => (
            <View key={`${s.part}-${i}`} style={styles.sense}>
              <Text style={[Type.caption, styles.part]}>{s.part}</Text>
              {s.definitions.map((d, j) => (
                <Text key={j} style={[Type.small, styles.body]}>{`${j + 1}. ${d}`}</Text>
              ))}
              {s.example ? <Text style={[Type.small, styles.example]}>{`“${s.example}”`}</Text> : null}
            </View>
          ))}
        </View>
      )}
      <Text style={[Type.caption, styles.muted]}>Meanings from Wiktionary, the free dictionary, through dictionaryapi.dev.</Text>
    </View>
  );
}

const APPEARANCES = [
  { value: 'light', label: 'Light' },
  { value: 'sepia', label: 'Sepia' },
  { value: 'dark', label: 'Night' },
] as const;

/** The page colour, and the size of the words (a book keeps its printed layout, so the page grows with them). */
export function AppearanceTool({ reading }: { reading: LiveReading }) {
  const percent = Math.round(reading.scale * 100);
  return (
    <View style={styles.stack}>
      <Text style={[Type.bodyStrong, styles.title]}>Page colour</Text>
      <Segmented label="Page colour" options={APPEARANCES} value={reading.appearance} onChange={(a: Appearance) => reading.setAppearance(a)} />
      <Text style={[Type.bodyStrong, styles.title]}>Text size</Text>
      <View style={styles.row}>
        <Button label="Smaller" icon="minus" variant="secondary" compact onPress={() => reading.zoom(-1)} disabled={reading.scale <= ZOOM.min} />
        <Text style={[Type.bodyStrong, styles.title, styles.percent]}>{`${percent}%`}</Text>
        <Button label="Larger" icon="plus" variant="secondary" compact onPress={() => reading.zoom(1)} disabled={reading.scale >= ZOOM.max} />
      </View>
      <Text style={[Type.caption, styles.muted]}>A book keeps its printed layout, so its words grow with the page. Wider than the screen, the page scrolls sideways too.</Text>
    </View>
  );
}

/** Save Offline: what it is, who may use it, and where. */
export function OfflineTool() {
  const status = useOfflineStatus();
  if (status.isPending) return <ActivityIndicator color={Maple.blue} accessibilityLabel="Checking offline access" />;
  if (status.error || !status.data) return <Text style={[Type.small, styles.error]}>{status.error?.message ?? 'Could not check offline access.'}</Text>;
  const s = status.data;
  const days = Math.round(s.max_hours / 24);
  return (
    <View style={styles.stack}>
      <View style={styles.note}>
        <Icon name="lock" size={IconSize.standard} color={Maple.blue} />
        <Text style={[Type.small, styles.body, styles.flex]}>
          {`Save Offline keeps a book on your phone or tablet, locked to it, so you can read without a connection for up to ${days} days. When you are online again, renew it yourself to keep reading: Maple never renews it for you.`}
        </Text>
      </View>
      {s.reason === 'premium' ? (
        <>
          <Text style={[Type.small, styles.body]}>Books are saved in the Maple app for Android and iPhone. Open this book there and choose Save Offline.</Text>
          <Text style={[Type.caption, styles.muted]}>{`${s.devices} of ${s.max_devices} devices in use for offline reading.`}</Text>
        </>
      ) : s.reason === 'premium_required' ? (
        <>
          <Text style={[Type.small, styles.body]}>Secure offline reading is part of Premium.</Text>
          <Button label="See Premium" variant="secondary" compact onPress={() => router.push('/learn/plan')} />
        </>
      ) : (
        <Text style={[Type.small, styles.muted]}>Offline reading is for learners.</Text>
      )}
    </View>
  );
}

async function shareBook(link: string, title: string): Promise<void> {
  try {
    if (Platform.OS !== 'web') {
      await Share.share({ message: `${title}\n${link}` });
      return;
    }
    if (typeof navigator.share === 'function') {
      await navigator.share({ title, url: link }).catch(() => undefined);
      return;
    }
    await navigator.clipboard.writeText(link);
    toast('Link copied.');
  } catch {
    toast('Could not share the link.');
  }
}

/** Share the book's own link in Maple: only people who can open it in Maple will see it. */
export function ShareTool({ b }: { b: LiveBook }) {
  const link = bookLink(b.id);
  if (!link) return <Text style={[Type.small, styles.muted]}>This book can’t be shared from here.</Text>;
  return (
    <View style={styles.stack}>
      <Text style={[Type.small, styles.body]}>Share this book’s page in Maple. Only people who can open it in Maple will see it; the book’s file itself is never shared.</Text>
      <Text style={[Type.small, styles.linkBox]} selectable>
        {link}
      </Text>
      <Button label="Share link" icon="share" onPress={() => shareBook(link, b.title)} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  title: { color: Maple.navy },
  body: { color: Maple.body },
  muted: { color: Maple.secondary },
  error: { color: Maple.errorText },
  link: { color: Maple.blueText, fontWeight: '600' },
  hover: { backgroundColor: Maple.blueSoft },
  stack: { gap: Space.sm },
  list: { gap: Space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  rail: { width: 92, alignItems: 'stretch', gap: Space.xxs, paddingVertical: Space.sm, paddingHorizontal: Space.xxs, borderLeftWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  railBtn: { alignItems: 'center', gap: Space.xxs, paddingVertical: Space.xs, paddingHorizontal: Space.xxs, borderRadius: Radius.sm },
  railOn: { backgroundColor: Maple.blueSelected },
  railHover: { backgroundColor: Maple.blueSoft },
  railText: { color: Maple.body, textAlign: 'center' },
  railTextOn: { color: Maple.blueText, fontWeight: '600' },
  panel: { position: 'absolute', top: Space.sm, right: Space.sm, bottom: Space.sm, width: 360, maxWidth: '92%', borderRadius: Radius.md, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface, overflow: 'hidden' },
  panelHead: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingLeft: Space.md, paddingRight: Space.xs, paddingVertical: Space.xs, borderBottomWidth: 1, borderColor: Maple.border },
  panelBody: { gap: Space.sm, padding: Space.md },
  hit: { gap: 2, padding: Space.xs, borderRadius: Radius.sm, borderWidth: 1, borderColor: Maple.blueSelected },
  mark: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingLeft: Space.xs, borderRadius: Radius.sm, borderWidth: 1, borderColor: Maple.blueSelected },
  markText: { flex: 1, minWidth: 0, gap: 2, padding: Space.xs, borderRadius: Radius.sm },
  swatch: { width: 12, height: 32, borderRadius: Radius.sm },
  sense: { gap: Space.xxs },
  part: { color: Maple.blueText, fontWeight: '700', textTransform: 'uppercase' },
  example: { color: Maple.secondary, fontStyle: 'italic' },
  percent: { minWidth: 56, textAlign: 'center' },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm, padding: Space.sm, borderRadius: Radius.md, backgroundColor: Maple.blueSoft },
  linkBox: { color: Maple.body, padding: Space.sm, borderRadius: Radius.sm, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.subtle },
});
