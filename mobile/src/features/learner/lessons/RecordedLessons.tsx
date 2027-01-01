/**
 * Recorded Live Lessons (Edwin, 1 Jan 2027): every live class the learner may watch again, newest first, with where they
 * stopped. One kept on a lesson opens that lesson's page, so its place is the same from a course, a class or here.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { type ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import type { Picture } from '@/components/picture';
import { Button, ErrorText } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { Overlay, Palette } from '@/constants/palette';
import { L, LightFrame } from '@/features/learner/frame/LightFrame';
import { HIDDEN } from '@/lib/hidden';

import { useKept } from './kept';
import { ClearFilters, LessonSearch, Picker } from './LessonParts';
import { EVERYTHING, heldOn, lengthLabel, narrowed, type Recording, type RecordingsAsked, type RecordingsPage, resumeAt, showing, watchState } from './recordings';
import { VideoHead } from './VideoHead';
import { VideoPages } from './VideoPages';

/** What the page asks for waits this long after the last letter typed. */
const TYPING_MS = 300;
const DATES = [
  { days: 0, label: 'Any time', short: 'Any' },
  { days: 7, label: 'Last 7 days' },
  { days: 30, label: 'Last 30 days' },
  { days: 92, label: 'Last 3 months' },
  { days: 366, label: 'Last 12 months' },
] as const;
const ALL = 'all';

/** What the tab asks for: kept while another tab is open, and its words sent only once typing stops. */
export function useRecordingsAsked() {
  const [asked, setAsked] = useKept<RecordingsAsked>('recordings', EVERYTHING);
  const [words, setWords] = useState(asked.words);
  useEffect(() => {
    const later = setTimeout(() => setWords(asked.words), TYPING_MS);
    return () => clearTimeout(later);
  }, [asked.words]);
  return { asked, setAsked, sent: { ...asked, words } };
}

export interface RecordedLessonsProps {
  hero: Picture | null;
  asked: RecordingsAsked;
  onAsk: (asked: RecordingsAsked) => void;
  /** Undefined until the first page has come. */
  page?: RecordingsPage;
  /** Why it could not be read, and how to try again. */
  error?: string;
  onRetry?: () => void;
  onOpen: (r: Recording) => void;
}

const BUTTON = { new: 'Watch Recording', started: 'Resume', watched: 'Watch again', gone: 'Not available' } as const;

function Thumb({ r, phone, onOpen }: { r: Recording; phone: boolean; onOpen?: () => void }) {
  const part = r.done ? 1 : Math.min(1, r.watched / Math.max(1, r.seconds));
  const box = [s.thumb, phone && s.thumbP, !r.available && s.faded];
  const face = (
    <>
      <LinearGradient colors={[Palette.teal950d, Palette.teal950c]} style={StyleSheet.absoluteFill} />
      {/* In a View of its own, or a browser paints the board's shading over it. */}
      <View>
        <Icon name="play" size={phone ? 28 : 34} color={L.white} />
      </View>
      <Text style={s.length}>{lengthLabel(r.seconds)}</Text>
      {part > 0 ? <View style={[s.bar, { width: `${part * 100}%` }]} /> : null}
    </>
  );
  // The button beside it says the same, so a keyboard or a screen reader meets it once.
  return onOpen ? (
    <Pressable style={box} onPress={onOpen} focusable={false} tabIndex={-1} {...HIDDEN}>
      {face}
    </Pressable>
  ) : (
    <View style={box} {...HIDDEN}>
      {face}
    </View>
  );
}

function Row({ r, phone, first, onOpen }: { r: Recording; phone: boolean; first: boolean; onOpen: (r: Recording) => void }) {
  const state = watchState(r);
  const filled = state === 'started';
  const facts = [r.teacher, heldOn(r.held_at), ...(state === 'started' ? [resumeAt(r)] : state === 'gone' ? ['Your teacher has taken this recording down'] : [])];
  const open = state === 'gone' ? undefined : () => onOpen(r);
  return (
    <View style={[s.row, phone && s.rowP, first && s.rowFirst]}>
      <View style={[s.rowMain, phone ? s.rowMainP : s.flex]}>
        <Thumb r={r} phone={phone} onOpen={open} />
        <View style={s.flex}>
          <Text style={s.subject}>{r.subject}</Text>
          <Text style={[s.title, phone && s.titleP]}>{r.title}</Text>
          <Text style={[s.facts, phone && s.factsP]}>
            {facts.join('  •  ')}
            {state === 'watched' ? (
              <>
                {'  •  '}
                <Text style={s.watched}>✓ Watched</Text>
              </>
            ) : null}
          </Text>
        </View>
      </View>
      {open ? (
        <Pressable style={[s.button, phone && s.buttonP, filled && s.buttonOn]} onPress={open} accessibilityRole="button" accessibilityLabel={`${BUTTON[state]}: ${r.title}`}>
          {r.locked ? <Icon name="lock" size={15} color={L.ink} /> : null}
          <Text style={[s.buttonText, filled && s.buttonTextOn]}>{BUTTON[state]}</Text>
        </Pressable>
      ) : (
        <Text style={[s.gone, phone && s.buttonP]}>{BUTTON.gone}</Text>
      )}
    </View>
  );
}

function Filters({ asked, onAsk, subjects, phone }: { asked: RecordingsAsked; onAsk: (a: RecordingsAsked) => void; subjects: readonly string[]; phone: boolean }) {
  const choose = (some: Partial<RecordingsAsked>) => onAsk({ ...asked, ...some, page: 1 });
  const search = <LessonSearch label="Search recordings" value={asked.words} onChange={(words) => choose({ words })} />;
  const pickers = [
    <Picker
      key="subject"
      label="Subject"
      value={asked.subject || ALL}
      shown={phone && !asked.subject ? 'All' : undefined}
      options={[{ value: ALL, label: 'All subjects' }, ...subjects.map((v) => ({ value: v, label: v }))]}
      onChange={(v) => choose({ subject: v === ALL ? '' : v })}
    />,
    <Picker
      key="date"
      label="Date"
      value={String(asked.days)}
      shown={phone && !asked.days ? DATES[0].short : undefined}
      options={DATES.map((d) => ({ value: String(d.days), label: d.label }))}
      onChange={(v) => choose({ days: Number(v) })}
    />,
  ];
  if (phone) {
    return (
      <View style={s.filtersP}>
        {search}
        <View style={s.pickersP}>
          {pickers.map((p) => (
            <View key={p.key} style={s.flex}>
              {p}
            </View>
          ))}
        </View>
      </View>
    );
  }
  return (
    <View style={s.filters}>
      <View style={s.search}>{search}</View>
      {pickers.map((p) => (
        <View key={p.key} style={s.picker}>
          {p}
        </View>
      ))}
    </View>
  );
}

function Pages({ page, onPage }: { page: RecordingsPage; onPage: (n: number) => void }) {
  const last = Math.ceil(page.total / page.page_size);
  if (last <= 1) return null;
  const step = (to: number, label: string, icon: 'chevronLeft' | 'chevronRight') => {
    const off = to < 1 || to > last;
    return (
      <Pressable style={[s.pageButton, off && s.faded]} onPress={() => onPage(to)} disabled={off} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: off }}>
        <Icon name={icon} size={16} color={L.ink} />
      </Pressable>
    );
  };
  return (
    <View style={s.pages}>
      {step(page.page - 1, 'Previous page', 'chevronLeft')}
      <Text style={s.facts} accessibilityLiveRegion="polite">{`Page ${page.page} of ${last}`}</Text>
      {step(page.page + 1, 'Next page', 'chevronRight')}
    </View>
  );
}

function List({ page, asked, error, onRetry, onAsk, onOpen, phone }: Omit<RecordedLessonsProps, 'hero'> & { phone: boolean }) {
  if (error) {
    return (
      <View style={s.note}>
        <ErrorText message={error} />
        {onRetry ? <Button label="Try again" variant="secondary" onPress={onRetry} /> : null}
      </View>
    );
  }
  if (!page) {
    return (
      <View style={s.note}>
        <ActivityIndicator color={Maple.blue} accessibilityLabel="Loading your recorded lessons" />
      </View>
    );
  }
  if (!page.recordings.length) {
    return (
      <View style={s.note}>
        <Text style={s.noteText}>{narrowed(asked) ? 'No recordings match.' : 'No recordings yet. When one of your live classes is recorded, you can watch it again here.'}</Text>
        {narrowed(asked) ? <ClearFilters onPress={() => onAsk(EVERYTHING)} /> : null}
      </View>
    );
  }
  return (
    <>
      {page.recordings.map((r, i) => (
        <Row key={r.key} r={r} phone={phone} first={i === 0} onOpen={onOpen} />
      ))}
      <Pages page={page} onPage={(n) => onAsk({ ...asked, page: n })} />
    </>
  );
}

function Recordings({ phone = false, ...rest }: RecordedLessonsProps & { phone?: boolean }) {
  const { page, asked, onAsk, error } = rest;
  // Only a page that is there is counted: one that failed must not say how many there are.
  const count = page && !error ? `${phone || !page.recordings.length ? '' : 'Showing '}${showing(page)}` : null;
  return (
    <>
      <Filters asked={asked} onAsk={onAsk} subjects={page?.subjects ?? []} phone={phone} />
      <View style={s.card}>
        <View style={[s.cardHead, phone && s.cardHeadP]}>
          <Text style={[s.cardTitle, phone && s.cardTitleP]} accessibilityRole="header">
            All recordings
          </Text>
          {count ? (
            <Text style={s.facts} accessibilityLiveRegion="polite">
              {count}
            </Text>
          ) : null}
        </View>
        <List {...rest} phone={phone} />
      </View>
    </>
  );
}

const NAME = 'Recorded Live Lessons';

export function RecordedLessonsDesk(props: RecordedLessonsProps): ReactNode {
  return (
    <LightFrame above={<VideoPages open="recordings" />}>
      <VideoHead hero={props.hero} title={NAME} sub="Watch your live classes again. Every recording your teachers have posted, newest first." />
      <Recordings {...props} />
    </LightFrame>
  );
}

export function RecordedLessonsPhone(props: RecordedLessonsProps): ReactNode {
  return (
    <View style={s.phoneRoot}>
      <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={s.phone}>
        <VideoPages open="recordings" />
        <VideoHead phone title={NAME} sub="Every live class you can watch again, newest first." />
        <Recordings {...props} phone />
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  phoneRoot: { flex: 1, backgroundColor: L.canvas },
  phone: { gap: 14, padding: 16, paddingBottom: 110 },
  filters: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 16 },
  search: { width: 360 },
  picker: { width: 230 },
  filtersP: { gap: 10 },
  pickersP: { flexDirection: 'row', gap: 10 },
  card: { overflow: 'hidden', borderRadius: Radii.card, borderWidth: 1, borderColor: L.line, backgroundColor: L.white },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.sm, paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: L.line },
  cardHeadP: { paddingHorizontal: 14 },
  cardTitle: { fontSize: 20, lineHeight: 26, fontWeight: '700', color: L.ink },
  cardTitleP: { fontSize: 18, lineHeight: 24 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 20, padding: 14, borderTopWidth: 1, borderTopColor: L.line },
  rowP: { flexDirection: 'column', alignItems: 'stretch', gap: 12, padding: 12 },
  rowFirst: { borderTopWidth: 0 },
  rowMain: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  // No flex here: in a column even `flex: 0` gives it no height of its own in a browser.
  rowMainP: { gap: 12 },
  thumb: { width: 168, height: 96, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderRadius: 10 },
  thumbP: { width: 112, height: 74 },
  faded: { opacity: 0.45 },
  length: { position: 'absolute', right: 6, bottom: 8, overflow: 'hidden', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 5, fontSize: 12, fontWeight: '600', color: L.white, backgroundColor: Overlay.blackA65 },
  bar: { position: 'absolute', left: 0, bottom: 0, height: 4, backgroundColor: Maple.blueLine },
  subject: { fontSize: 13, fontWeight: '600', color: L.blue },
  title: { marginTop: 2, fontSize: 17, lineHeight: 23, fontWeight: '600', color: L.ink },
  titleP: { fontSize: 15, lineHeight: 20 },
  facts: { marginTop: 4, fontSize: 14, lineHeight: 21, color: L.body },
  factsP: { fontSize: 13, lineHeight: 19 },
  watched: { fontWeight: '600', color: L.green },
  button: { width: 170, minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: L.white },
  buttonP: { width: '100%' },
  buttonOn: { borderColor: L.blue, backgroundColor: L.blue },
  buttonText: { fontSize: 15, fontWeight: '600', color: L.ink },
  buttonTextOn: { color: L.white },
  gone: { width: 170, paddingVertical: 10, fontSize: 14, fontWeight: '600', textAlign: 'center', color: L.muted },
  note: { alignItems: 'center', gap: 10, paddingHorizontal: 20, paddingVertical: 32 },
  noteText: { fontSize: 14, lineHeight: 21, textAlign: 'center', color: L.body },
  pages: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14, paddingVertical: 12, borderTopWidth: 1, borderTopColor: L.line },
  pageButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 10, borderWidth: 1, borderColor: L.line, backgroundColor: L.white },
});
