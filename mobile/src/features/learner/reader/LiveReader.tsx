/**
 * The reader for a library item from the API. A book Maple holds is read as one column of pages that
 * scrolls. On a wide screen: the book's panel on the left (contents, bookmarks, notes and related
 * resources), a toolbar over the pages (page, zoom, appearance, full-width reading, Mark as Completed),
 * and the reading tools down the right. Both sides fold away, so the pages fill most of the screen, and
 * full-width reading hides the app's own bars too. On a phone: a header, the pages, and a toolbar along the
 * bottom whose tools open as sheets. Words selected on a page can be highlighted, noted, looked up or read
 * aloud. An item that is only a web address shows its head and where it opens.
 */
import { router, useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { type ReactNode, useEffect, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Button, IconButton, Tap } from '@/components/ui';
import { IconSize, Maple, Space } from '@/constants/maple';
import { Radius, Type } from '@/constants/theme';
import type { IconName } from '@/lib/icons';
import { PAGE_GUTTER, PAGE_MAX_WIDTH } from '@/lib/layout';
import { useHoldReaderFocus } from '@/lib/reader-focus';
import { frameBody } from '@/features/learner/home/frameBody';

import { BookQuestions } from './BookQuestions';
import { BackToLibrary, hasLiveSide, LiveBookTop, LiveOpen, LiveSide } from './LiveBookOpen';
import { READER_REF_WIDTH as REF_WIDTH, READER_TRIM as TRIM, usePageBookmark } from './LiveReaderParts';
import type { LiveBook } from './live-book';
import { ZOOM } from './pdf-book';
import { ReaderSide, type SideTab } from './ReaderSide';
import { bookLink, RailButton, TOOL_TITLES, ToolBody, type ToolId, ToolPanel, ToolRail, useSaveOffline } from './ReaderTools';
import type { LiveReading } from './useLiveReading';

interface LiveReaderProps {
  b: LiveBook;
  onOpen: () => void;
  onComplete: () => void;
  saving: boolean;
}

interface ReadingProps extends LiveReaderProps {
  reading: LiveReading;
}

/** The teacher's questions about the pages (approved by Edwin, 25 Dec 2026). */
function PageQuestions({ b, reading }: { b: LiveBook; reading: LiveReading }) {
  return <BookQuestions item={b.id} title={b.title} level={b.level} page={reading.page} pages={reading.pages} onGo={reading.turnTo} />;
}

const toLibrary = () => router.push('/learn/library');

/** Words selected on a page that asked for a note or a word: the tool to open, and what to start it with. */
function useReaderRequests(reading: LiveReading, open: (tool: ToolId) => void) {
  const [seen, setSeen] = useState(0);
  const [noteSeed, setNoteSeed] = useState<{ page: number; quote: string; seq: number } | null>(null);
  const [word, setWord] = useState<{ word: string; seq: number } | null>(null);
  const r = reading.request;
  // Adjusted while rendering, once per request, as React advises, rather than in an effect.
  if (r && r.seq !== seen) {
    setSeen(r.seq);
    if (r.kind === 'note') {
      setNoteSeed({ page: r.page, quote: r.quote, seq: r.seq });
      open('note');
    } else {
      setWord({ word: r.word, seq: r.seq });
      open('dictionary');
    }
  }
  return { noteSeed, word };
}

/** Only a learner finishes a book on Maple's record. */
function CompleteButton({ b, onComplete, saving }: Pick<LiveReaderProps, 'b' | 'onComplete' | 'saving'>) {
  if (!b.keepsProgress) return null;
  return <Button label={b.completed ? 'Completed' : 'Mark as Completed'} icon="check" compact onPress={onComplete} disabled={b.completed || saving} />;
}

interface ToolbarProps {
  b: LiveBook;
  reading: LiveReading;
  side: boolean;
  onSide: () => void;
  focus: boolean;
  onFocus: () => void;
  appearanceOpen: boolean;
  onAppearance: () => void;
  onComplete: () => void;
  saving: boolean;
}

/** Over the pages: the contents toggle, the book, the page and its turns, zoom, appearance and full-width reading. */
function DeskToolbar({ b, reading, side, onSide, focus, onFocus, appearanceOpen, onAppearance, onComplete, saving }: ToolbarProps) {
  const { page, pages } = reading;
  return (
    <View style={styles.toolbar}>
      {focus ? null : <IconButton icon={side ? 'panelLeftClose' : 'panelLeftOpen'} label={side ? 'Hide contents' : 'Show contents'} onPress={onSide} />}
      <Tap style={styles.back} onPress={toLibrary} label="Back to Library" role="link" hoverStyle={styles.hoverSoft}>
        <Icon name="chevronLeft" size={IconSize.inline} color={Maple.blueText} />
        <Text style={[Type.small, styles.link]}>Library</Text>
      </Tap>
      <Text style={[Type.bodyStrong, styles.title, styles.barTitle]} numberOfLines={1}>
        {b.title}
      </Text>
      <View style={styles.group}>
        <IconButton icon="chevronLeft" label="Previous page" onPress={() => reading.turnTo(page - 1)} disabled={page <= 1} />
        <Text style={[Type.small, styles.title, styles.pageText]} accessibilityLiveRegion="polite">
          {pages ? `Page ${page} of ${pages}` : 'Opening…'}
        </Text>
        <IconButton icon="chevronRight" label="Next page" onPress={() => reading.turnTo(page + 1)} disabled={pages === 0 || page >= pages} />
      </View>
      <View style={styles.rule} />
      <View style={styles.group}>
        <IconButton icon="minus" label="Zoom out" onPress={() => reading.zoom(-1)} disabled={reading.scale <= ZOOM.min} />
        <Text style={[Type.small, styles.title, styles.zoomText]}>{`${Math.round(reading.scale * 100)}%`}</Text>
        <IconButton icon="plus" label="Zoom in" onPress={() => reading.zoom(1)} disabled={reading.scale >= ZOOM.max} />
      </View>
      <View style={styles.rule} />
      <IconButton icon="appearance" label="Appearance" variant={appearanceOpen ? 'outline' : 'plain'} onPress={onAppearance} />
      <IconButton icon={focus ? 'shrink' : 'expand'} label={focus ? 'Leave full-width reading' : 'Full-width reading'} variant={focus ? 'outline' : 'plain'} onPress={onFocus} />
      {focus ? null : <CompleteButton b={b} onComplete={onComplete} saving={saving} />}
    </View>
  );
}

/** A book Maple holds, on a wide screen. */
export function LiveReaderDesk({ b, reading, onComplete, saving }: ReadingProps) {
  const [side, setSide] = useState(true);
  const [rail, setRail] = useState(true);
  const [focus, setFocus] = useState(false);
  const [tab, setTab] = useState<SideTab>('contents');
  const [tool, setTool] = useState<ToolId | null>(null);
  const inFront = useIsFocused();
  // Full-width reading: the app's top bar and the free-month strip step aside too.
  useHoldReaderFocus(focus && inFront);
  const { noteSeed, word } = useReaderRequests(reading, setTool);

  useEffect(() => {
    if (!focus || Platform.OS !== 'web' || typeof document === 'undefined') return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFocus(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [focus]);

  const flip = (t: ToolId) => setTool((open) => (open === t ? null : t));
  const content = (
    <View style={[styles.desk, !focus && styles.deskFramed]}>
      {side && !focus ? (
        <ScrollView automaticallyAdjustKeyboardInsets style={styles.side} contentContainerStyle={styles.sideScroll} keyboardShouldPersistTaps="handled">
          <ReaderSide b={b} reading={reading} tab={tab} onTab={setTab} onGo={reading.turnTo} />
        </ScrollView>
      ) : null}
      <View style={styles.center}>
        <DeskToolbar
          b={b}
          reading={reading}
          side={side}
          onSide={() => setSide((s) => !s)}
          focus={focus}
          onFocus={() => setFocus((f) => !f)}
          appearanceOpen={tool === 'appearance'}
          onAppearance={() => flip('appearance')}
          onComplete={onComplete}
          saving={saving}
        />
        <View style={styles.pages}>
          {reading.view}
          {tool ? <ToolPanel tool={tool} b={b} reading={reading} word={word} noteSeed={noteSeed} onGo={reading.turnTo} onClose={() => setTool(null)} /> : null}
        </View>
        {focus ? null : <PageQuestions b={b} reading={reading} />}
      </View>
      {focus ? null : rail ? (
        <ToolRail b={b} reading={reading} open={tool} onOpen={flip} onHide={() => setRail(false)} />
      ) : (
        <View style={styles.railClosed}>
          <IconButton icon="panelRightOpen" label="Show reading tools" onPress={() => setRail(true)} />
        </View>
      )}
    </View>
  );
  if (focus) return content;
  return (
    <View style={styles.deskShell}>
      <View style={styles.deskContainer}>{content}</View>
    </View>
  );
}

/** A web address with no book Maple holds: its head, where it opens, and its side panel. */
export function LiveOpenDesk({ b, onOpen, onComplete, saving }: LiveReaderProps) {
  return (
    <View style={styles.canvas}>
      <View style={styles.body}>
        <LiveBookTop b={b} onComplete={onComplete} saving={saving} />
        <View style={styles.cols}>
          <View style={[styles.card, styles.pageCol]}>
            <BackToLibrary />
            <LiveOpen b={b} onOpen={onOpen} />
          </View>
          {hasLiveSide(b) ? (
            <View style={[styles.card, styles.openSide]}>
              <LiveSide b={b} />
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

/** An icon button on the phone reader's navy header. */
function HeadButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Tap style={styles.headBtn} onPress={onPress} label={label} hoverStyle={styles.headHover}>
      <Icon name={icon} size={IconSize.standard} color={Maple.white} />
    </Tap>
  );
}

/** A button on the phone reader's bottom toolbar: an icon over its name. */
function ToolButton({ icon, label, onPress, on = false, disabled = false }: { icon: IconName; label: string; onPress: () => void; on?: boolean; disabled?: boolean }) {
  return (
    <Tap style={[styles.tool, on && styles.toolOn]} onPress={onPress} label={label} selected={on} disabled={disabled}>
      <Icon name={icon} size={IconSize.standard} color={on ? Maple.blue : Maple.secondary} />
      <Text style={[Type.caption, on ? styles.link : styles.muted]}>{label}</Text>
    </Tap>
  );
}

type Sheet = ToolId | 'side' | 'more';

/** A sheet over the bottom of the pages on a phone. */
function PhoneSheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <View style={styles.sheet} accessibilityViewIsModal>
      <View style={styles.sheetHead}>
        <Text style={[Type.heading, styles.title, styles.flex]} accessibilityRole="header">
          {title}
        </Text>
        <IconButton icon="close" label={`Close ${title}`} onPress={onClose} />
      </View>
      <ScrollView automaticallyAdjustKeyboardInsets style={styles.flex} contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </View>
  );
}

interface MoreProps {
  b: LiveBook;
  reading: LiveReading;
  onOpen: (sheet: Sheet) => void;
  onBare: () => void;
  onComplete: () => void;
  saving: boolean;
}

/** The phone reader's other tools. */
function MoreTools({ b, reading, onOpen, onBare, onComplete, saving }: MoreProps) {
  const offline = useSaveOffline();
  const link = bookLink(b.id);
  return (
    <View style={styles.moreBody}>
      <View style={styles.grid}>
        <RailButton icon="search" label="Search" onPress={() => onOpen('search')} />
        <RailButton icon="highlighter" label="Highlights" onPress={() => onOpen('highlight')} />
        <RailButton icon="dictionary" label="Dictionary" onPress={() => onOpen('dictionary')} />
        {reading.speech ? <RailButton icon={reading.readAloud ? 'stop' : 'volume'} label={reading.readAloud ? 'Stop Reading' : 'Read Aloud'} on={reading.readAloud} onPress={() => reading.setReadAloud(!reading.readAloud)} /> : null}
        {offline ? <RailButton icon="saveOffline" label="Save Offline" onPress={() => onOpen('offline')} /> : null}
        {link ? <RailButton icon="share" label="Share" onPress={() => onOpen('share')} /> : null}
        <RailButton icon="expand" label="Full Screen" onPress={onBare} />
      </View>
      <CompleteButton b={b} onComplete={onComplete} saving={saving} />
    </View>
  );
}

/** A book Maple holds, on a phone. */
export function LiveReaderPhone({ b, reading, onComplete, saving }: ReadingProps) {
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [tab, setTab] = useState<SideTab>('contents');
  const [bare, setBare] = useState(false);
  // A book takes the whole screen: the app's top bar, tab bar and free-month strip step aside, so this
  // header and toolbar sit under the notch and over the home indicator themselves. Only while the reader
  // is in front: it stays mounted under the pages opened from it, and they keep their bars.
  const inFront = useIsFocused();
  useHoldReaderFocus(inFront);
  const insets = useSafeAreaInsets();
  const mark = usePageBookmark(b.id, reading.page);
  const { noteSeed, word } = useReaderRequests(reading, setSheet);
  const go = (page: number) => {
    reading.turnTo(page);
    setSheet(null);
  };
  const openSide = (t: SideTab) => {
    setTab(t);
    setSheet((s) => (s === 'side' && tab === t ? null : 'side'));
  };
  const title = sheet === 'side' ? 'Book' : sheet === 'more' ? 'More' : sheet ? TOOL_TITLES[sheet] : '';
  return (
    <View style={styles.phoneRoot}>
      {/* White status-bar icons over the navy header, only while the reader is in front. */}
      {inFront ? <StatusBar style={bare ? 'dark' : 'light'} /> : null}
      {bare ? null : (
        <View style={[styles.phoneHead, { paddingTop: Space.xs + insets.top }]}>
          <HeadButton icon="chevronLeft" label="Back to Library" onPress={toLibrary} />
          <View style={styles.flex}>
            <Text style={[Type.bodyStrong, styles.onDarkStrong]} numberOfLines={1} accessibilityRole="header">
              {b.title}
            </Text>
            <Text style={[Type.caption, styles.onDark]} numberOfLines={1}>
              {reading.pages ? `Page ${reading.page} of ${reading.pages}` : 'Opening…'}
            </Text>
          </View>
          <HeadButton icon="search" label="Search in this book" onPress={() => setSheet((s) => (s === 'search' ? null : 'search'))} />
        </View>
      )}
      <View style={styles.flex}>
        {reading.view}
        {bare ? (
          <View style={[styles.leaveBare, { top: Space.xs + insets.top }]}>
            <IconButton icon="shrink" label="Leave full screen" variant="outline" onPress={() => setBare(false)} />
          </View>
        ) : null}
        {sheet && !bare ? (
          <PhoneSheet title={title} onClose={() => setSheet(null)}>
            {sheet === 'side' ? (
              <ReaderSide b={b} reading={reading} tab={tab} onTab={setTab} onGo={go} />
            ) : sheet === 'more' ? (
              <MoreTools
                b={b}
                reading={reading}
                onOpen={setSheet}
                onBare={() => {
                  setSheet(null);
                  setBare(true);
                }}
                onComplete={onComplete}
                saving={saving}
              />
            ) : (
              <ToolBody tool={sheet} b={b} reading={reading} word={word} noteSeed={noteSeed} onGo={go} />
            )}
          </PhoneSheet>
        ) : null}
      </View>
      {bare ? null : <PageQuestions b={b} reading={reading} />}
      {bare ? null : (
        <View style={[styles.tools, { paddingBottom: insets.bottom }]}>
          <ToolButton icon="listBullet" label="Contents" onPress={() => openSide('contents')} on={sheet === 'side' && tab === 'contents'} />
          <ToolButton icon="notes" label="Notes" onPress={() => openSide('notes')} on={sheet === 'side' && tab === 'notes'} />
          <ToolButton icon={mark.on ? 'bookmarkOn' : 'bookmark'} label="Bookmark" onPress={mark.toggle} on={mark.on} disabled={mark.busy || reading.pages === 0} />
          <ToolButton icon="textSize" label="Text" onPress={() => setSheet((s) => (s === 'appearance' ? null : 'appearance'))} on={sheet === 'appearance'} />
          <ToolButton icon="more" label="More" onPress={() => setSheet((s) => (s === 'more' ? null : 'more'))} on={sheet === 'more'} />
        </View>
      )}
    </View>
  );
}

/** A web address with no book Maple holds, on a phone. */
export function LiveOpenPhone({ b, onOpen, onComplete, saving }: LiveReaderProps) {
  return (
    <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={styles.phoneRoot} contentContainerStyle={styles.phoneScroll}>
      <LiveBookTop b={b} onComplete={onComplete} saving={saving} phone />
      <LiveOpen b={b} onOpen={onOpen} phone />
      {hasLiveSide(b) ? <LiveSide b={b} /> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0, minHeight: 0 },
  title: { color: Maple.navy },
  muted: { color: Maple.secondary },
  link: { color: Maple.blueText, fontWeight: '600' },
  onDark: { color: Maple.onBlueMuted },
  onDarkStrong: { color: Maple.white },
  hoverSoft: { backgroundColor: Maple.blueSelected },
  deskShell: { flex: 1, minHeight: 0, backgroundColor: Maple.canvas },
  deskContainer: { flex: 1, minHeight: 0, width: '100%', maxWidth: PAGE_MAX_WIDTH, alignSelf: 'center', paddingHorizontal: PAGE_GUTTER },
  desk: { flex: 1, minHeight: 0, flexDirection: 'row', backgroundColor: Maple.canvas },
  deskFramed: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: Maple.border },
  side: { width: 320, flexGrow: 0, borderRightWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  sideScroll: { padding: Space.md, paddingBottom: Space.xl },
  center: { flex: 1, minWidth: 0, minHeight: 0 },
  // On a laptop with both side columns open the controls don't fit one row, so they wrap: none may slide out of reach.
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.xs, paddingHorizontal: Space.sm, paddingVertical: Space.xxs, borderBottomWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  back: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: Space.xs, paddingVertical: 6, borderRadius: Radius.sm },
  barTitle: { flex: 1, minWidth: 120 },
  group: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  rule: { width: 1, height: 24, backgroundColor: Maple.border },
  pageText: { minWidth: 92, textAlign: 'center' },
  zoomText: { minWidth: 44, textAlign: 'center' },
  pages: { flex: 1, minHeight: 0 },
  railClosed: { paddingVertical: Space.sm, paddingHorizontal: Space.xxs, borderLeftWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  canvas: { width: REF_WIDTH, minHeight: 1024, backgroundColor: Maple.blueSoft },
  body: { gap: 12, ...frameBody({ top: 10, ...TRIM, bottom: 20 }) },
  cols: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  card: { gap: 12, padding: 14, borderRadius: Radius.lg, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.surface },
  pageCol: { flex: 1, minWidth: 0, padding: 12 },
  openSide: { width: 352, padding: 10, backgroundColor: Maple.blueSoft },
  phoneRoot: { flex: 1, backgroundColor: Maple.canvas },
  phoneScroll: { gap: 12, padding: 16, paddingBottom: 24 },
  phoneHead: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingHorizontal: Space.xs, paddingBottom: Space.xs, backgroundColor: Maple.blue },
  headBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.sm },
  headHover: { backgroundColor: Maple.onBlueTint },
  leaveBare: { position: 'absolute', right: Space.sm },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '80%', borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface, overflow: 'hidden' },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingLeft: Space.md, paddingRight: Space.xs, paddingVertical: Space.xs, borderBottomWidth: 1, borderColor: Maple.border },
  sheetBody: { gap: Space.sm, padding: Space.md, paddingBottom: Space.xl },
  moreBody: { gap: Space.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  tools: { flexDirection: 'row', borderTopWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  tool: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: Space.xs },
  toolOn: { backgroundColor: Maple.blueSoft },
});
