/**
 * Recorded Live Lessons (Edwin, 1 Jan 2027): every live class the learner may watch again, newest first, with where they
 * stopped. One kept on a lesson opens that lesson's page, so its place is the same from a course, a class or here. It is
 * drawn on the same page as Video Lessons (VideoShelf, Edwin, 2 Jan 2027).
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import type { Picture } from '@/components/picture';
import { Button, ErrorText, useShell } from '@/components/ui';
import { FilterGroup, FilterRow } from '@/components/ui/filter-column';
import { Maple, Radii } from '@/constants/maple';
import { countOf } from '@/lib/plural';

import { useKept } from './kept';
import { ChalkThumb, ClearFilters, LessonSearch, StateChip } from './LessonParts';
import { EVERYTHING, heldOn, narrowed, type Recording, type RecordingsAsked, type RecordingsPage, resumeAt, showing, watchState } from './recordings';
import { VideoShelf } from './VideoShelf';

/** What the page asks for waits this long after the last letter typed. */
const TYPING_MS = 300;
const DATES = [
  { days: 0, label: 'Any time' },
  { days: 7, label: 'Last 7 days' },
  { days: 30, label: 'Last 30 days' },
  { days: 92, label: 'Last 3 months' },
  { days: 366, label: 'Last 12 months' },
] as const;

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

const STATE = { new: 'new', started: 'progress', watched: 'done' } as const;

function Filters({ asked, onAsk, subjects }: { asked: RecordingsAsked; onAsk: (a: RecordingsAsked) => void; subjects: readonly string[] }) {
  const choose = (some: Partial<RecordingsAsked>) => onAsk({ ...asked, ...some, page: 1 });
  return (
    <>
      <FilterGroup title="Subjects">
        <FilterRow label="All subjects" on={!asked.subject} onPress={() => choose({ subject: '' })} />
        {subjects.map((name) => (
          <FilterRow key={name} label={name} on={asked.subject === name} onPress={() => choose({ subject: name })} />
        ))}
      </FilterGroup>
      <FilterGroup title="Date">
        {DATES.map((d) => (
          <FilterRow key={d.days} label={d.label} on={asked.days === d.days} onPress={() => choose({ days: d.days })} />
        ))}
      </FilterGroup>
    </>
  );
}

/** What stands in place of the recordings: an error, the wait, or that there are none. */
function noteFor({ page, asked, error, onRetry, onAsk }: RecordedLessonsProps) {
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
  if (page.recordings.length) return undefined;
  return (
    <View style={s.note}>
      <Text style={s.noteText}>{narrowed(asked) ? 'No recordings match.' : 'No recordings yet. When one of your live classes is recorded, you can watch it again here.'}</Text>
      {narrowed(asked) ? <ClearFilters onPress={() => onAsk(EVERYTHING)} /> : null}
    </View>
  );
}

/** A recording as its card says it: its subject, teacher and day, and where the learner stopped. */
function card(r: Recording, onOpen: (r: Recording) => void) {
  const state = watchState(r);
  const more = state === 'started' ? [resumeAt(r)] : state === 'gone' ? ['Your teacher has taken this recording down'] : [];
  const watched = r.done ? r.seconds : Math.min(r.watched, r.seconds);
  return {
    key: r.key,
    title: r.title,
    facts: [`${r.subject} • ${r.teacher}`, heldOn(r.held_at), ...more],
    // No chalkboard is kept of a live class, so its picture writes its subject.
    thumb: (height: number) => <ChalkThumb l={{ title: r.title, seconds: r.seconds, watched, board: r.subject }} height={height} />,
    chip: state === 'gone' ? <Text style={s.gone}>Not available</Text> : <StateChip state={r.locked ? 'locked' : STATE[state]} small />,
    onOpen: state === 'gone' ? undefined : () => onOpen(r),
    locked: r.locked,
  };
}

export function RecordedLessons(props: RecordedLessonsProps) {
  const { hero, page, asked, onAsk, error, onOpen } = props;
  const { wide } = useShell();
  const total = page && !error ? page.total : 0;
  return (
    <VideoShelf
      tab="recordings"
      title="Recorded Live Lessons"
      sub={wide ? 'Watch your live classes again. Every recording your teachers have posted, newest first.' : 'Every live class you can watch again, newest first.'}
      hero={hero}
      search={<LessonSearch label="Search recordings" value={asked.words} onChange={(words) => onAsk({ ...asked, words, page: 1 })} />}
      filters={<Filters asked={asked} onAsk={onAsk} subjects={page?.subjects ?? []} />}
      chosen={[asked.subject, asked.days ? DATES.find((d) => d.days === asked.days)?.label : ''].filter(Boolean).join(', ') || undefined}
      heading={asked.subject || 'All recordings'}
      // Only a page that is there is counted: one that failed must not say how many there are.
      count={page && total ? showing(page) : undefined}
      videos={(page?.recordings ?? []).map((r) => card(r, onOpen))}
      note={noteFor(props)}
      page={page?.page ?? 1}
      pages={page ? Math.max(1, Math.ceil(page.total / page.page_size)) : 1}
      onPage={(n) => onAsk({ ...asked, page: n })}
      show={`Show ${countOf(total, 'recording')}`}
    />
  );
}

const s = StyleSheet.create({
  note: { alignItems: 'center', gap: 10, paddingHorizontal: 20, paddingVertical: 40, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  noteText: { fontSize: 14, lineHeight: 21, textAlign: 'center', color: Maple.body },
  gone: { paddingVertical: 4, fontSize: 11.5, fontWeight: '600', color: Maple.secondary },
});
