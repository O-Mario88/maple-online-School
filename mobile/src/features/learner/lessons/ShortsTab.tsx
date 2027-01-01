/** Maple Shorts: one idea in about a minute, from verified teachers. Play opens the very Short pressed. */
import { LinearGradient } from 'expo-linear-gradient';
import { type Href, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Chip, ChipRow, EmptyState, ErrorText, Grid, Loading, Screen, useShell } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { Overlay, Palette } from '@/constants/palette';
import { Radius, Spacing, type Theme, Type } from '@/constants/theme';
import { useLearnerShorts, useSaveLearnerShort } from '@/features/learner/records-api';
import { useSubjectLibrary } from '@/features/learner/subjects/subjects-api';
import { useStyles } from '@/hooks/use-styles';
import { useAccess } from '@/lib/access/access-context';
import { useInFront } from '@/lib/media/in-front';
import { toast } from '@/lib/toast';

import { useKept } from './kept';
import { ClearFilters, LessonSearch } from './LessonParts';
import { ShortPlayer } from './ShortPlayer';
import { type ShortItem, shortsShown } from './shorts';
import { clock } from './videoLessons';
import { VideoPages } from './VideoPages';

/** The address that asks for a plan when the learner has none, and opens the Short when they have. */
const SHORTS = '/learn/shorts';

interface ShortsProps {
  items: readonly ShortItem[];
  savedIds: ReadonlySet<string>;
  onSave: (s: ShortItem) => void;
  /** The learner's own page of a subject. */
  subjectHref: (subject: string) => Href;
  /** A Short a link asked for. */
  asked?: string;
}

function ShortCard({ x, saved, onPlay, onSave, href }: { x: ShortItem; saved: boolean; onPlay: () => void; onSave: () => void; href: Href }) {
  const { styles } = useStyles(makeStyles);
  const { wide } = useShell();
  return (
    <View style={styles.card}>
      <Pressable style={[styles.video, !wide && styles.videoP]} onPress={onPlay} accessibilityRole="button" accessibilityLabel={`Play ${x.title}, ${clock(x.seconds)}`}>
        <LinearGradient colors={[Palette.teal950d, Palette.teal950c]} style={StyleSheet.absoluteFill} />
        <Text style={styles.board} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
          {x.board || x.subject}
        </Text>
        {/* In a View of its own, or a browser paints the board's shading over it. */}
        <View>
          <Icon name="play" size={54} color={Maple.surface} />
        </View>
        <Text style={styles.duration}>{clock(x.seconds)}</Text>
      </Pressable>
      <View style={styles.body}>
        <Text style={styles.subject}>{x.subject}</Text>
        <Text style={styles.title}>{x.title}</Text>
        <Text style={styles.teacher}>{`${x.teacher} · ${x.likes.toLocaleString()} likes`}</Text>
        <View style={styles.actions}>
          <Button label={saved ? 'Saved to flashcards' : 'Save to flashcards'} compact variant="secondary" onPress={onSave} />
          <Button label="Full subject" compact variant="ghost" onPress={() => router.push(href)} />
        </View>
      </View>
    </View>
  );
}

export function Shorts({ items, savedIds, onSave, subjectHref, asked }: ShortsProps) {
  const { styles } = useStyles(makeStyles);
  const { wide } = useShell();
  const { lockFor } = useAccess();
  const [subject, setSubject] = useKept('shorts.subject', '');
  const [words, setWords] = useKept('shorts.words', '');
  // A link's Short opens by itself, until it is closed.
  const [open, setOpen] = useState<string | undefined>(asked);
  // A link opened while a Short is showing puts its page in front, and the Short's box must not stay over it.
  const inFront = useInFront();
  if (!inFront && open) setOpen(undefined);
  const playing = items.find((x) => x.id === open);
  const shown = shortsShown(items, subject, words);
  const play = (x: ShortItem) => {
    if (x.locked || lockFor(SHORTS, x.id)) router.push(`${SHORTS}?short=${encodeURIComponent(x.id)}` as Href);
    else setOpen(x.id);
  };
  const close = () => {
    setOpen(undefined);
    if (asked) router.setParams({ short: undefined });
  };
  return (
    <>
      <View style={wide ? styles.search : null}>
        <LessonSearch label="Search shorts" value={words} onChange={setWords} />
      </View>
      <ChipRow>
        {['', ...new Set(items.map((x) => x.subject))].map((name) => (
          <Chip key={name} label={name || 'All'} selected={subject === name} onPress={() => setSubject(name)} />
        ))}
      </ChipRow>
      {shown.length === 0 ? (
        <View style={styles.none}>
          <Text style={styles.teacher}>No Shorts match.</Text>
          <ClearFilters
            onPress={() => {
              setSubject('');
              setWords('');
            }}
          />
        </View>
      ) : null}
      <Grid min={220}>
        {shown.map((x) => (
          <ShortCard key={x.id} x={x} saved={savedIds.has(x.id)} onPlay={() => play(x)} onSave={() => onSave(x)} href={subjectHref(x.subject)} />
        ))}
      </Grid>
      {playing ? <ShortPlayer key={playing.id} short={playing} onClose={close} /> : null}
    </>
  );
}

const PAGE = { title: 'Maple Shorts', subtitle: 'One idea in 60 seconds, from verified teachers', width: 'wide' } as const;

/** A design build's: the sample Shorts, saved on the page only. */
export function SampleShorts({ items, asked }: { items: readonly ShortItem[]; asked?: string }) {
  const [saved, setSaved] = useState<readonly string[]>([]);
  const save = (x: ShortItem) => {
    setSaved((was) => [...was, x.id]);
    toast(`${x.title} saved to your flashcards.`);
  };
  return (
    <Screen {...PAGE} above={<VideoPages open="shorts" />}>
      <Shorts items={items} savedIds={new Set(saved)} onSave={save} subjectHref={() => '/learn/subjects'} asked={asked} />
    </Screen>
  );
}

export function LiveShorts({ asked }: { asked?: string }) {
  const query = useLearnerShorts();
  const save = useSaveLearnerShort();
  const library = useSubjectLibrary();
  const [justSaved, setJustSaved] = useState<readonly string[]>([]);
  const items = useMemo(() => query.data?.shorts ?? [], [query.data]);
  const savedIds = new Set([...justSaved, ...items.filter((x) => x.saved).map((x) => x.id)]);
  const onSave = (x: ShortItem) => {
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
    <Screen {...PAGE} above={<VideoPages open="shorts" />}>
      {query.isPending ? <Loading label="Loading Maple Shorts" /> : null}
      {query.isError ? (
        <>
          <ErrorText message={query.error.message} />
          <Button label="Try again" variant="secondary" onPress={() => void query.refetch()} />
        </>
      ) : null}
      {query.isSuccess && items.length === 0 ? <EmptyState icon="play" title="No shorts published yet" body="Short revision clips from verified teachers will appear here." /> : null}
      {items.length > 0 ? <Shorts items={items} savedIds={savedIds} onSave={onSave} subjectHref={subjectHref} asked={asked} /> : null}
    </Screen>
  );
}

function makeStyles(t: Theme) {
  return StyleSheet.create({
    search: { width: 320 },
    none: { alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.four },
    card: { borderRadius: Radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: t.border, backgroundColor: t.backgroundElement },
    video: { aspectRatio: 4 / 3, alignItems: 'center', justifyContent: 'center' },
    videoP: { aspectRatio: 16 / 10 },
    board: { position: 'absolute', top: 14, left: 14, right: 14, fontSize: 17, fontStyle: 'italic', textAlign: 'center', color: Overlay.whiteA92 },
    duration: { position: 'absolute', right: 10, bottom: 10, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 5, fontSize: 13, fontWeight: '600', color: Maple.surface, backgroundColor: Overlay.blackA65 },
    body: { padding: Spacing.three, gap: Spacing.one },
    subject: { ...Type.overline, color: t.accentText },
    title: { ...Type.bodyStrong, color: t.text },
    teacher: { ...Type.caption, color: t.textSecondary },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginTop: Spacing.two },
  });
}
