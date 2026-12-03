import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui/controls';
import { type Home } from '@/features/learner/home/HomeFrame';
import { frameBody } from '@/features/learner/home/frameBody';

import { BackToLibrary, BookTop, BLUE, Contents, LINE, LiveBookBar, LiveBookTop, LiveContents, LiveOpen, NAVY, PageView, ReadAloud, ReaderBar, WHITE } from './ReaderBody';
import { ActivityModal, hasLiveSide, LiveSide, QuizModal, SidePanel } from './ReaderPanel';
import type { LiveBook } from './live-book';
import type { Reader } from './useBookReader';
import type { LiveReading } from './useLiveReading';
import { Maple } from '@/constants/maple';

/** The reference is 1536 wide; the learner sidebar is 187 and the header 54. */
export const READER_REF_WIDTH = 1536;
/** The body's own side margins beside the frame's sidebar strip; trimmed so it lines up with the top bar. */
export const READER_TRIM = { left: 18, right: 12 } as const;

function useQuizzes(x: Reader) {
  const [quiz, setQuiz] = useState<'quick' | 'chapter' | null>(null);
  const [activity, setActivity] = useState(false);
  const modals = (
    <>
      <QuizModal key={quiz ?? 'none'} title={quiz === 'chapter' ? `${x.chapter?.title ?? x.r.book.title} Quiz` : 'Quick Questions'} questions={quiz === 'chapter' ? x.r.chapterQuiz : quiz === 'quick' ? x.r.quickQuestions : null} onClose={() => setQuiz(null)} />
      <ActivityModal x={x} open={activity} onClose={() => setActivity(false)} />
    </>
  );
  return { open: setQuiz, activity: () => setActivity(true), modals };
}

/** The desktop reader (beside the app's one header and sidebar): the book head, contents, the page and the learning panel. */
export function ReaderDesk({ x, h }: { x: Reader; h: Home }) {
  const q = useQuizzes(x);
  if (x.focus) {
    return (
      <View style={[styles.canvas, styles.focusCanvas]}>
        <View style={styles.focusCol}>
          <ReaderBar x={x} />
          <PageView x={x} />
          <ReadAloud x={x} />
        </View>
        {q.modals}
      </View>
    );
  }
  return (
    <View style={styles.canvas}>
      <View style={styles.body}>
        <BookTop x={x} />
        <View style={styles.cols}>
          <View style={[styles.card, styles.contents]}>
            <Contents x={x} />
          </View>
          <View style={[styles.card, styles.reader]}>
            <ReaderBar x={x} />
            <PageView x={x} />
            <ReadAloud x={x} />
          </View>
          <View style={[styles.card, styles.side]}>
            <SidePanel x={x} onQuiz={q.open} onActivity={q.activity} />
          </View>
        </View>
      </View>
      {q.modals}
    </View>
  );
}

/** The phone reader: book head, a contents drawer, the page, the learning panel, and read aloud pinned at the bottom. */
export function ReaderPhone({ x, h }: { x: Reader; h: Home }) {
  const q = useQuizzes(x);
  const insets = useSafeAreaInsets();
  const [contents, setContents] = useState(false);
  return (
    <View style={styles.phoneRoot}>
      {x.focus ? <View style={{ height: insets.top }} /> : null}
      <ScrollView contentContainerStyle={styles.phone} keyboardShouldPersistTaps="handled">
        {x.focus ? null : <BookTop x={x} phone />}
        <View style={styles.phoneBar}>
          <Pressable style={styles.contentsBtn} onPress={() => setContents((c) => !c)} accessibilityRole="button" accessibilityState={{ expanded: contents }} accessibilityLabel="Book contents">
            <Icon name="listBullet" size={16} color={NAVY} />
            <Text style={styles.contentsText} numberOfLines={1}>
              {x.chapter?.title ?? 'Contents'}
            </Text>
            <Icon name={contents ? 'chevronDown' : 'chevronRight'} size={14} color={NAVY} />
          </Pressable>
        </View>
        {contents ? (
          <View style={[styles.card, styles.phoneCard]}>
            <Contents x={x} onPick={() => setContents(false)} />
          </View>
        ) : null}
        <ReaderBar x={x} phone />
        <PageView x={x} phone />
        {x.focus ? (
          <Pressable style={styles.leave} onPress={() => x.setFocus(false)} accessibilityRole="button" accessibilityLabel="Leave focus mode">
            <Text style={styles.leaveText}>Leave Focus Mode</Text>
          </Pressable>
        ) : (
          <SidePanel x={x} onQuiz={q.open} onActivity={q.activity} />
        )}
      </ScrollView>
      <View style={[styles.phoneFoot, { paddingBottom: 8 + (x.focus ? insets.bottom : 0) }]}>
        <ReadAloud x={x} phone />
      </View>
      {q.modals}
    </View>
  );
}

interface LiveReaderProps {
  b: LiveBook;
  /** The book's pages when Maple holds it and this build draws them; otherwise the item opens from a button. */
  reading: LiveReading | null;
  onOpen: () => void;
  onComplete: () => void;
  saving: boolean;
}

/**
 * The desktop reader for a library item from the API: its head, its contents and pages when Maple holds the
 * book (or else where it opens), and the side panel when it has one.
 */
export function LiveReaderDesk({ b, reading, onOpen, onComplete, saving }: LiveReaderProps) {
  return (
    <View style={styles.canvas}>
      <View style={styles.body}>
        <LiveBookTop b={b} onComplete={onComplete} saving={saving} />
        <View style={styles.cols}>
          {reading && reading.contents.length > 0 ? (
            <View style={[styles.card, styles.contents]}>
              <LiveContents contents={reading.contents} page={reading.page} onPick={reading.turnTo} />
            </View>
          ) : null}
          <View style={[styles.card, styles.reader]}>
            {reading ? (
              <>
                <LiveBookBar page={reading.page} pages={reading.pages} onTurn={reading.turnTo} onZoom={reading.zoom} />
                {reading.view}
              </>
            ) : (
              <>
                <View style={styles.phoneBar}>
                  <BackToLibrary />
                </View>
                <LiveOpen b={b} onOpen={onOpen} />
              </>
            )}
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

/** The phone reader for a library item from the API: a contents drawer and the pages when Maple holds the book. */
export function LiveReaderPhone({ b, reading, onOpen, onComplete, saving }: LiveReaderProps) {
  const [contents, setContents] = useState(false);
  return (
    <View style={styles.phoneRoot}>
      <ScrollView contentContainerStyle={styles.phone}>
        <LiveBookTop b={b} onComplete={onComplete} saving={saving} phone />
        {reading && reading.contents.length > 0 ? (
          <>
            <View style={styles.phoneBar}>
              <Tap style={styles.contentsBtn} onPress={() => setContents((c) => !c)} label="Book contents" selected={contents}>
                <Icon name="listBullet" size={16} color={NAVY} />
                <Text style={styles.contentsText}>Contents</Text>
                <Icon name={contents ? 'chevronDown' : 'chevronRight'} size={14} color={NAVY} />
              </Tap>
            </View>
            {contents ? (
              <View style={[styles.card, styles.phoneCard]}>
                <LiveContents
                  contents={reading.contents}
                  page={reading.page}
                  onPick={(p) => {
                    reading.turnTo(p);
                    setContents(false);
                  }}
                />
              </View>
            ) : null}
          </>
        ) : null}
        {reading ? (
          <>
            <LiveBookBar page={reading.page} pages={reading.pages} onTurn={reading.turnTo} onZoom={reading.zoom} phone />
            {reading.view}
          </>
        ) : (
          <LiveOpen b={b} onOpen={onOpen} phone />
        )}
        {hasLiveSide(b) ? <LiveSide b={b} /> : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  canvas: { width: READER_REF_WIDTH, minHeight: 1024, backgroundColor: Maple.blueSoft },
  focusCanvas: { alignItems: 'center', paddingVertical: 24, backgroundColor: Maple.warningSoft },
  focusCol: { width: 1040, gap: 14 },
  body: { gap: 12, ...frameBody({ top: 10, ...READER_TRIM, bottom: 20 }) },
  cols: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  card: { padding: 14, borderRadius: 14, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  contents: { width: 238 },
  reader: { flex: 1, minWidth: 0, gap: 12, padding: 12 },
  side: { width: 352, padding: 10, backgroundColor: Maple.blueSoft },
  phoneRoot: { flex: 1, backgroundColor: Maple.blueSoft },
  phone: { gap: 12, padding: 16, paddingBottom: 24 },
  phoneBar: { flexDirection: 'row', gap: 8 },
  contentsBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, height: 42, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  contentsText: { flex: 1, minWidth: 0, fontSize: 14, fontWeight: '600', color: NAVY },
  phoneCard: { padding: 12 },
  leave: { alignSelf: 'center', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 20, backgroundColor: BLUE },
  leaveText: { fontSize: 14, fontWeight: '700', color: WHITE },
  phoneFoot: { paddingHorizontal: 12, paddingTop: 8, backgroundColor: Maple.blueSoft, borderTopWidth: 1, borderColor: LINE },
});
