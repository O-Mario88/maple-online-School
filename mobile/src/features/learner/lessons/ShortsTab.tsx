/**
 * Maple Shorts: one idea in about a minute, from verified teachers, played one after another as on YouTube Shorts
 * (ShortsFeed). The search and the subjects stand on the left on a laptop, as on the other two tabs; on a phone they
 * open from the button over the video.
 */
import { type Href, router } from 'expo-router';
import { type ReactNode, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, EmptyState, ErrorText, Loading, PageTitle, useContentWidth, useShell } from '@/components/ui';
import { FILTER_COLUMN, FILTER_COLUMN_GAP, FilterGroup, FilterRow } from '@/components/ui/filter-column';
import { Sheet } from '@/components/ui/Sheet';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Overlay } from '@/constants/palette';
import { useLearnerShorts, useLikeLearnerShort, useSaveLearnerShort } from '@/features/learner/records-api';
import { useSubjectLibrary } from '@/features/learner/subjects/subjects-api';
import { useAccess } from '@/lib/access/access-context';
import { PAGE_GUTTER_PHONE, PAGE_TOP, pageContentWidth } from '@/lib/layout';
import { countOf } from '@/lib/plural';
import { toast } from '@/lib/toast';

import { useKept } from './kept';
import { ClearFilters, LessonSearch } from './LessonParts';
import { type ShortItem, shortsShown } from './shorts';
import { ShortsFeed } from './ShortsFeed';
import { VideoPages } from './VideoPages';

/** The address that asks for a plan when the learner has none, and opens the Short when they have. */
const SHORTS = '/learn/shorts';
const NAME = 'Maple Shorts';

/** The tabs, and under them what fills the rest of the page. */
function Frame({ children }: { children: ReactNode }) {
  const { wide } = useShell();
  const width = pageContentWidth(useContentWidth());
  return (
    <View style={s.page}>
      <View style={wide ? [s.tabs, { width }] : s.tabsP}>
        <VideoPages open="shorts" />
      </View>
      <View style={wide ? [s.body, { width }] : s.bodyP}>{children}</View>
    </View>
  );
}

interface ShortsProps {
  items: readonly ShortItem[];
  savedIds: ReadonlySet<string>;
  onSave: (s: ShortItem) => void;
  onLike: (s: ShortItem, liked: boolean) => void;
  /** The learner's own page of a subject. */
  subjectHref: (subject: string) => Href;
  /** A Short a link asked for. */
  asked?: string;
}

export function Shorts({ items, savedIds, onSave, onLike, subjectHref, asked }: ShortsProps) {
  const { wide } = useShell();
  const { lockFor } = useAccess();
  const [subject, setSubject] = useKept('shorts.subject', '');
  const [words, setWords] = useKept('shorts.words', '');
  // Coming back from another tab, the feed is where it was left.
  const [at, setAt] = useKept<string | undefined>('shorts.at', undefined);
  const [finding, setFinding] = useState(false);
  const shown = shortsShown(items, subject, words);
  const clear = () => {
    setSubject('');
    setWords('');
  };
  const inWords = shortsShown(items, '', words);
  const subjects = (
    <FilterGroup title="Subjects">
      <FilterRow label="All subjects" count={inWords.length} on={!subject} onPress={() => setSubject('')} />
      {[...new Set(items.map((x) => x.subject))].map((name) => (
        <FilterRow key={name} label={name} count={inWords.filter((x) => x.subject === name).length} on={subject === name} onPress={() => setSubject(name)} />
      ))}
    </FilterGroup>
  );
  const search = <LessonSearch label="Search shorts" value={words} onChange={setWords} />;
  const over = (
    <View style={s.over} pointerEvents="box-none">
      <PageTitle style={s.overTitle}>{NAME}</PageTitle>
      <Pressable style={s.find} onPress={() => setFinding(true)} accessibilityRole="button" accessibilityLabel="Search and subjects">
        <Icon name="search" size={20} color={Maple.white} />
      </Pressable>
    </View>
  );
  return (
    <>
      {wide ? (
        <View style={s.column} role="group" accessibilityLabel="Find a Short">
          <View>
            <PageTitle style={s.title}>{NAME}</PageTitle>
            <Text style={s.sub}>One idea in 60 seconds, from verified teachers</Text>
          </View>
          {search}
          {subjects}
        </View>
      ) : null}
      {shown.length ? (
        <ShortsFeed
          // Another choice of Shorts starts from its first.
          key={`${subject}|${words}`}
          items={shown}
          start={asked ?? at}
          onShown={setAt}
          stage={wide}
          top={wide ? null : over}
          liked={(x) => x.liked ?? false}
          likes={(x) => x.likes}
          onLike={(x) => onLike(x, !x.liked)}
          saved={(x) => savedIds.has(x.id)}
          onSave={onSave}
          onSubject={(x) => router.push(subjectHref(x.subject))}
          locked={(x) => (x.locked ?? false) || lockFor(SHORTS, x.id) !== null}
          onPlans={(x) => router.push(`${SHORTS}?short=${encodeURIComponent(x.id)}` as Href)}
        />
      ) : (
        <View style={s.none}>
          <Text style={s.sub}>No Shorts match.</Text>
          <ClearFilters onPress={clear} />
        </View>
      )}
      <Sheet visible={finding && !wide} title="Search and subjects" onClose={() => setFinding(false)}>
        {search}
        {subjects}
        <Button label={`Show ${countOf(shown.length, 'Short')}`} onPress={() => setFinding(false)} />
      </Sheet>
    </>
  );
}

/** A design build's: the sample Shorts, liked and saved on the page only. */
export function SampleShorts({ items, asked }: { items: readonly ShortItem[]; asked?: string }) {
  const [saved, setSaved] = useState<readonly string[]>([]);
  const [liked, setLiked] = useState<readonly string[]>([]);
  const save = (x: ShortItem) => {
    if (saved.includes(x.id)) return;
    setSaved((was) => [...was, x.id]);
    toast(`${x.title} saved to your flashcards.`);
  };
  const shown = items.map((x) => (liked.includes(x.id) ? { ...x, liked: true, likes: x.likes + 1 } : x));
  return (
    <Frame>
      <Shorts
        items={shown}
        savedIds={new Set(saved)}
        onSave={save}
        onLike={(x, on) => setLiked((was) => (on ? [...was, x.id] : was.filter((id) => id !== x.id)))}
        subjectHref={() => '/learn/subjects'}
        asked={asked}
      />
    </Frame>
  );
}

export function LiveShorts({ asked }: { asked?: string }) {
  const query = useLearnerShorts();
  const save = useSaveLearnerShort();
  const like = useLikeLearnerShort();
  const library = useSubjectLibrary();
  const [justSaved, setJustSaved] = useState<readonly string[]>([]);
  const items = useMemo(() => query.data?.shorts ?? [], [query.data]);
  const savedIds = new Set([...justSaved, ...items.filter((x) => x.saved).map((x) => x.id)]);
  const onSave = (x: ShortItem) => {
    if (savedIds.has(x.id)) return;
    setJustSaved((was) => [...was, x.id]);
    save.mutate(x.id, {
      onSuccess: () => toast(`${x.title} saved to your flashcards.`),
      onError: (e) => {
        setJustSaved((was) => was.filter((id) => id !== x.id));
        toast(e.message);
      },
    });
  };
  const subjectHref = (name: string): Href => {
    const mine = library.data?.subjects.find((x) => x.name.toLowerCase() === name.toLowerCase());
    return mine ? { pathname: '/learn/subjects/[key]', params: { key: mine.key } } : '/learn/subjects';
  };
  return (
    <Frame>
      {query.isSuccess && items.length > 0 ? (
        <Shorts items={items} savedIds={savedIds} onSave={onSave} onLike={(x, liked) => like.mutate({ slug: x.id, liked }, { onError: (e) => toast(e.message) })} subjectHref={subjectHref} asked={asked} />
      ) : (
        <View style={s.none}>
          <PageTitle style={s.title}>{NAME}</PageTitle>
          {query.isPending ? <Loading label="Loading Maple Shorts" /> : null}
          {query.isError ? (
            <>
              <ErrorText message={query.error.message} />
              <Button label="Try again" variant="secondary" onPress={() => void query.refetch()} />
            </>
          ) : null}
          {query.isSuccess ? <EmptyState icon="play" title="No shorts published yet" body="Short revision clips from verified teachers will appear here." /> : null}
        </View>
      )}
    </Frame>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, minHeight: 0, backgroundColor: Maple.canvas },
  tabs: { alignSelf: 'center', paddingTop: PAGE_TOP },
  tabsP: { paddingHorizontal: PAGE_GUTTER_PHONE, paddingTop: Space.xs },
  body: { flex: 1, minHeight: 0, flexDirection: 'row', alignSelf: 'center', gap: FILTER_COLUMN_GAP },
  bodyP: { flex: 1, minHeight: 0 },
  column: { width: FILTER_COLUMN, alignSelf: 'flex-start', gap: Space.md, marginTop: Space.sm, padding: Space.md, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  title: { color: Maple.navy },
  sub: { ...TypeScale.bodySecondary, marginTop: 2, color: Maple.body },
  over: { position: 'absolute', top: 10, left: 14, right: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  overTitle: { fontSize: 18, lineHeight: 24, fontWeight: '700', color: Maple.white },
  find: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: Overlay.blackA45 },
  none: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Space.sm, padding: Space.lg },
});
