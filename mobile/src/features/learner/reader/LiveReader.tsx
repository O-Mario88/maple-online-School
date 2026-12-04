/**
 * The reader for a library item from the API. A book Maple holds is read in the reader's design: on a
 * wide screen a breadcrumb, a toolbar (page turns, zoom, bookmark, full page), the numbered contents, the
 * page and the learner's notes; on a phone a header, Content / Contents / Notes, the page with how far
 * through the book it is, and a reading toolbar. An item that is only a web address shows its head and
 * where it opens. Offline copies, downloads and highlights have no record yet and stay out.
 */
import { router, useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { type ReactNode, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Button, Segmented, Tap } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { Radius, Type } from '@/constants/theme';
import type { IconName } from '@/lib/icons';
import { useHoldReaderFocus } from '@/lib/reader-focus';
import { frameBody } from '@/features/learner/home/frameBody';

import { BackToLibrary, hasLiveSide, LiveBookTop, LiveOpen, LiveSide } from './LiveBookOpen';
import { NotesPane, NumberedContents, PageTrack, READER_REF_WIDTH as REF_WIDTH, READER_TRIM as TRIM, usePageBookmark } from './LiveReaderParts';
import type { LiveBook } from './live-book';
import type { LiveReading } from './useLiveReading';

interface LiveReaderProps {
  b: LiveBook;
  /** The book's pages when Maple holds it; otherwise the item opens from a button. */
  reading: LiveReading | null;
  onOpen: () => void;
  onComplete: () => void;
  saving: boolean;
}

const toLibrary = () => router.push('/learn/library');

/** An icon button on the reader's dark bars. */
function BarButton({ icon, label, onPress, on = false, disabled = false }: { icon: IconName; label: string; onPress: () => void; on?: boolean; disabled?: boolean }) {
  return (
    <Tap style={[styles.barBtn, on && styles.barBtnOn]} onPress={onPress} label={label} selected={on} disabled={disabled} hoverStyle={styles.barHover}>
      <Icon name={icon} size={18} color={disabled ? Maple.onBlueMuted : Maple.white} />
    </Tap>
  );
}

function CompleteButton({ b, onComplete, saving }: Pick<LiveReaderProps, 'b' | 'onComplete' | 'saving'>) {
  return <Button label={b.completed ? 'Completed' : 'Mark as Completed'} icon="check" compact onPress={onComplete} disabled={b.completed || saving} />;
}

/** Library › Subject › Title. */
function Breadcrumb({ b }: { b: LiveBook }) {
  return (
    <View style={styles.crumbs} accessibilityRole="none">
      <Tap onPress={toLibrary} label="Library" role="link" style={styles.crumbLink} hoverStyle={styles.hoverSoft}>
        <Text style={[Type.small, styles.link]}>Library</Text>
      </Tap>
      {b.subject ? (
        <>
          <Icon name="chevronRight" size={14} color={Maple.secondary} />
          <Text style={[Type.small, styles.muted]}>{b.subject}</Text>
        </>
      ) : null}
      <Icon name="chevronRight" size={14} color={Maple.secondary} />
      <Text style={[Type.small, styles.crumbHere]} numberOfLines={1}>
        {b.title}
      </Text>
    </View>
  );
}

/** The dark toolbar over the page: back, the title, page turns, zoom, bookmark and full page. */
function DeskToolbar({ b, reading, full, onFull }: { b: LiveBook; reading: LiveReading; full: boolean; onFull: () => void }) {
  const mark = usePageBookmark(b.id, reading.page);
  const { page, pages } = reading;
  return (
    <View style={styles.toolbar}>
      <Tap style={styles.back} onPress={toLibrary} label="Back to Library" role="link" hoverStyle={styles.barHover}>
        <Icon name="chevronLeft" size={16} color={Maple.white} />
        <Text style={[Type.small, styles.onDarkStrong]}>Back to Library</Text>
      </Tap>
      <Text style={[Type.bodyStrong, styles.onDarkStrong, styles.barTitle]} numberOfLines={1}>
        {b.title}
      </Text>
      <View style={styles.group}>
        <BarButton icon="chevronLeft" label="Previous page" onPress={() => reading.turnTo(page - 1)} disabled={page <= 1} />
        <Text style={[Type.small, styles.onDark]}>{pages ? `Page ${page} of ${pages}` : 'Opening…'}</Text>
        <BarButton icon="chevronRight" label="Next page" onPress={() => reading.turnTo(page + 1)} disabled={pages === 0 || page >= pages} />
      </View>
      <View style={styles.rule} />
      <View style={styles.group}>
        <BarButton icon="minus" label="Zoom out" onPress={() => reading.zoom(-1)} />
        <Text style={[Type.small, styles.onDark, styles.zoomText]}>{`${Math.round(reading.scale * 100)}%`}</Text>
        <BarButton icon="plus" label="Zoom in" onPress={() => reading.zoom(1)} />
      </View>
      <View style={styles.rule} />
      <BarButton icon={mark.on ? 'bookmarkOn' : 'bookmark'} label={mark.on ? 'Remove this page’s bookmark' : 'Bookmark this page'} onPress={mark.toggle} on={mark.on} disabled={mark.busy || pages === 0} />
      <BarButton icon="expand" label={full ? 'Show contents and notes' : 'Full page'} onPress={onFull} on={full} />
    </View>
  );
}

function Card({ title, children, style }: { title?: string; children: ReactNode; style?: object }) {
  return (
    <View style={[styles.card, style]}>
      {title ? (
        <Text style={[Type.heading, styles.title]} accessibilityRole="header">
          {title}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

/** A web address with no book Maple holds: its head, where it opens, and its side panel. */
function OpenDesk({ b, onOpen, onComplete, saving }: LiveReaderProps) {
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
            <View style={[styles.card, styles.side]}>
              <LiveSide b={b} />
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

export function LiveReaderDesk(props: LiveReaderProps) {
  const { b, reading, onComplete, saving } = props;
  const [full, setFull] = useState(false);
  if (!reading) return <OpenDesk {...props} />;
  return (
    <View style={styles.canvas}>
      <View style={styles.body}>
        <View style={styles.crumbRow}>
          <Breadcrumb b={b} />
          <CompleteButton b={b} onComplete={onComplete} saving={saving} />
        </View>
        <DeskToolbar b={b} reading={reading} full={full} onFull={() => setFull((f) => !f)} />
        <View style={styles.cols}>
          {full ? null : (
            <Card title="Table of Contents" style={styles.tocCol}>
              <NumberedContents contents={reading.contents} page={reading.page} onPick={reading.turnTo} />
              <View style={styles.progress}>
                <Text style={[Type.caption, styles.muted]}>Your progress</Text>
                <PageTrack page={reading.page} pages={reading.pages} onTurn={reading.turnTo} />
              </View>
            </Card>
          )}
          <View style={[styles.card, styles.pageCol]}>{reading.view}</View>
          {full ? null : (
            <Card style={styles.notesCol}>
              <NotesPane item={b.id} page={reading.page} onGo={reading.turnTo} />
            </Card>
          )}
        </View>
      </View>
    </View>
  );
}

type Tab = 'content' | 'contents' | 'notes';
const TABS = [
  { value: 'content', label: 'Content' },
  { value: 'contents', label: 'Contents' },
  { value: 'notes', label: 'Notes' },
] as const;

/** A button on the phone reader's bottom toolbar: an icon over its name. */
function ToolButton({ icon, label, onPress, on = false, disabled = false }: { icon: IconName; label: string; onPress: () => void; on?: boolean; disabled?: boolean }) {
  return (
    <Tap style={[styles.tool, on && styles.toolOn]} onPress={onPress} label={label} selected={on} disabled={disabled}>
      <Icon name={icon} size={20} color={on ? Maple.blue : Maple.secondary} />
      <Text style={[Type.caption, on ? styles.link : styles.muted]}>{label}</Text>
    </Tap>
  );
}

/** A web address with no book Maple holds, on a phone. */
function OpenPhone({ b, onOpen, onComplete, saving }: LiveReaderProps) {
  return (
    <ScrollView style={styles.phoneRoot} contentContainerStyle={styles.phoneScroll}>
      <LiveBookTop b={b} onComplete={onComplete} saving={saving} phone />
      <LiveOpen b={b} onOpen={onOpen} phone />
      {hasLiveSide(b) ? <LiveSide b={b} /> : null}
    </ScrollView>
  );
}

export function LiveReaderPhone(props: LiveReaderProps) {
  const { b, reading, onComplete, saving } = props;
  const [tab, setTab] = useState<Tab>('content');
  const [tray, setTray] = useState<'zoom' | 'more' | null>(null);
  // A book takes the whole screen: the app's top bar, tab bar and free-month strip step aside, so this
  // header and toolbar sit under the notch and over the home indicator themselves. Only while the reader
  // is in front: it stays mounted under the pages opened from it, and they keep their bars.
  const inFront = useIsFocused();
  useHoldReaderFocus(reading !== null && inFront);
  const insets = useSafeAreaInsets();
  if (!reading) return <OpenPhone {...props} />;
  const go = (page: number) => {
    reading.turnTo(page);
    setTab('content');
  };
  const toggleTray = (t: 'zoom' | 'more') => setTray((open) => (open === t ? null : t));
  return (
    <View style={styles.phoneRoot}>
      {/* White status-bar icons over the navy header, only while the reader is in front. */}
      {inFront ? <StatusBar style="light" /> : null}
      <View style={[styles.phoneHead, { paddingTop: 10 + insets.top }]}>
        <BarButton icon="chevronLeft" label="Back to Library" onPress={toLibrary} />
        <View style={styles.headIcon}>
          <Icon name={b.icon} size={18} color={Maple.white} />
        </View>
        <View style={styles.headText}>
          <Text style={[Type.bodyStrong, styles.onDarkStrong]} numberOfLines={1} accessibilityRole="header">
            {b.title}
          </Text>
          {b.sub ? (
            <Text style={[Type.caption, styles.onDark]} numberOfLines={1}>
              {b.sub}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={styles.tabs}>
        <Segmented label="Reader" options={TABS} value={tab} onChange={setTab} />
      </View>
      <ScrollView style={styles.flex} contentContainerStyle={styles.phoneScroll} keyboardShouldPersistTaps="handled">
        {/* The page stays mounted under the other tabs, so the book isn't opened again. */}
        <View style={[styles.pageWrap, tab !== 'content' && styles.hidden]}>
          <PageTrack page={reading.page} pages={reading.pages} onTurn={reading.turnTo} />
          {reading.view}
        </View>
        {tab === 'contents' ? (
          <Card title="Contents">
            <NumberedContents contents={reading.contents} page={reading.page} onPick={go} />
          </Card>
        ) : null}
        {tab === 'notes' ? (
          <Card>
            <NotesPane item={b.id} page={reading.page} onGo={go} />
          </Card>
        ) : null}
      </ScrollView>
      {tray === 'zoom' ? (
        <View style={styles.tray}>
          <Text style={[Type.small, styles.title, styles.flex]}>Page size</Text>
          <Button label="Zoom out" icon="minus" variant="secondary" compact onPress={() => reading.zoom(-1)} />
          <Text style={[Type.small, styles.title, styles.zoomText]}>{`${Math.round(reading.scale * 100)}%`}</Text>
          <Button label="Zoom in" icon="plus" variant="secondary" compact onPress={() => reading.zoom(1)} />
        </View>
      ) : null}
      {tray === 'more' ? (
        <View style={styles.tray}>
          <Button label="Previous page" icon="arrowLeft" variant="secondary" compact onPress={() => reading.turnTo(reading.page - 1)} disabled={reading.page <= 1} />
          <Button label="Next page" icon="arrowRight" variant="secondary" compact onPress={() => reading.turnTo(reading.page + 1)} disabled={reading.pages === 0 || reading.page >= reading.pages} />
          <View style={styles.flex} />
          <CompleteButton b={b} onComplete={onComplete} saving={saving} />
        </View>
      ) : null}
      <PhoneTools b={b} reading={reading} tab={tab} tray={tray} onTab={setTab} onTray={toggleTray} bottom={insets.bottom} />
    </View>
  );
}

interface PhoneToolsProps {
  b: LiveBook;
  reading: LiveReading;
  tab: Tab;
  tray: 'zoom' | 'more' | null;
  onTab: (tab: Tab) => void;
  onTray: (tray: 'zoom' | 'more') => void;
  /** Room left for the home indicator. */
  bottom: number;
}

/** Contents, Notes, Bookmark, Zoom and More along the bottom of the phone reader. */
function PhoneTools({ b, reading, tab, tray, onTab, onTray, bottom }: PhoneToolsProps) {
  const mark = usePageBookmark(b.id, reading.page);
  const flip = (t: Tab) => onTab(tab === t ? 'content' : t);
  return (
    <View style={[styles.tools, { paddingBottom: bottom }]}>
      <ToolButton icon="listBullet" label="Contents" onPress={() => flip('contents')} on={tab === 'contents'} />
      <ToolButton icon="notes" label="Notes" onPress={() => flip('notes')} on={tab === 'notes'} />
      <ToolButton icon={mark.on ? 'bookmarkOn' : 'bookmark'} label="Bookmark" onPress={mark.toggle} on={mark.on} disabled={mark.busy || reading.pages === 0} />
      <ToolButton icon="search" label="Zoom" onPress={() => onTray('zoom')} on={tray === 'zoom'} />
      <ToolButton icon="more" label="More" onPress={() => onTray('more')} on={tray === 'more'} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hidden: { display: 'none' },
  title: { color: Maple.navy },
  muted: { color: Maple.secondary },
  link: { color: Maple.blueText, fontWeight: '600' },
  onDark: { color: Maple.onBlueMuted },
  onDarkStrong: { color: Maple.white },
  hoverSoft: { backgroundColor: Maple.blueSelected },
  canvas: { width: REF_WIDTH, minHeight: 1024, backgroundColor: Maple.blueSoft },
  body: { gap: 12, ...frameBody({ top: 10, ...TRIM, bottom: 20 }) },
  crumbRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  crumbs: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
  crumbLink: { paddingHorizontal: 4, paddingVertical: 2, borderRadius: Radius.sm },
  crumbHere: { flexShrink: 1, fontWeight: '600', color: Maple.navy },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 8, borderRadius: Radius.md, backgroundColor: Maple.blue },
  back: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 8, borderRadius: Radius.sm, borderWidth: 1, borderColor: Maple.onBlueLine },
  barTitle: { flex: 1, minWidth: 0, textAlign: 'center' },
  group: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rule: { width: 1, height: 24, backgroundColor: Maple.onBlueLine },
  zoomText: { minWidth: 44, textAlign: 'center' },
  barBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.sm },
  barBtnOn: { backgroundColor: Maple.onBlueTint },
  barHover: { backgroundColor: Maple.onBlueTint },
  cols: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  card: { gap: 12, padding: 14, borderRadius: Radius.lg, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.surface },
  tocCol: { width: 280 },
  progress: { gap: 6, paddingTop: 12, borderTopWidth: 1, borderColor: Maple.blueSelected },
  pageCol: { flex: 1, minWidth: 0, padding: 12 },
  notesCol: { width: 360 },
  side: { width: 352, padding: 10, backgroundColor: Maple.blueSoft },
  phoneRoot: { flex: 1, backgroundColor: Maple.blueSoft },
  phoneScroll: { gap: 12, padding: 16, paddingBottom: 24 },
  phoneHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, paddingVertical: 10, backgroundColor: Maple.blue },
  headIcon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.sm, backgroundColor: Maple.onBlueTint },
  headText: { flex: 1, minWidth: 0 },
  tabs: { paddingHorizontal: 16, paddingTop: 12 },
  pageWrap: { gap: 12 },
  tray: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.surface },
  tools: { flexDirection: 'row', borderTopWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.surface },
  tool: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: 8 },
  toolOn: { backgroundColor: Maple.blueSoft },
});
