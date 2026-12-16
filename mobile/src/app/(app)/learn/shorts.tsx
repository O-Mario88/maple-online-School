import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Chip, ChipRow, EmptyState, ErrorText, Grid, Loading, Screen } from '@/components/ui';
import { Radius, Spacing, type Theme, Type } from '@/constants/theme';
import { useLearnerShorts, useSaveLearnerShort } from '@/features/learner/records-api';
import { PreviewScreen } from '@/features/preview/PreviewScreen';
import { useStyles } from '@/hooks/use-styles';
import { mockData } from '@/lib/mock';
import { toast } from '@/lib/toast';

interface ShortItem {
  id: string;
  title: string;
  subject: string;
  teacher: string;
  seconds: number;
  likes: number;
}

function ShortsGrid({ items, savedIds, onSave }: { items: readonly ShortItem[]; savedIds: ReadonlySet<string>; onSave: (s: ShortItem) => void }) {
  const { theme, styles } = useStyles(makeStyles);
  const [subjectFilter, setSubjectFilter] = useState<string | undefined>(undefined);
  const subjects = ['All', ...Array.from(new Set(items.map((s) => s.subject)))];
  const shown = subjectFilter && subjectFilter !== 'All' ? items.filter((s) => s.subject === subjectFilter) : items;

  return (
    <>
      <ChipRow>
        {subjects.map((sub) => (
          <Chip
            key={sub}
            label={sub}
            selected={(subjectFilter ?? 'All') === sub}
            onPress={() => setSubjectFilter(sub === 'All' ? undefined : sub)}
          />
        ))}
      </ChipRow>
      <Grid min={220}>
        {shown.map((s) => {
          const isSaved = savedIds.has(s.id);
          return (
            <View key={s.id} style={styles.card} accessible accessibilityLabel={`${s.title} by ${s.teacher}, ${s.seconds} seconds`}>
              <View style={styles.video}>
                <Icon name="play" size={40} color={theme.sidebarText} />
                <Text style={styles.duration}>0:{String(s.seconds).padStart(2, '0')}</Text>
              </View>
              <View style={styles.body}>
                <Text style={styles.subject}>{s.subject}</Text>
                <Text style={styles.title}>{s.title}</Text>
                <Text style={styles.teacher}>
                  {s.teacher} · {s.likes.toLocaleString()} likes
                </Text>
                <View style={styles.actions}>
                  <Button
                    label={isSaved ? 'Saved to flashcards' : 'Save to flashcards'}
                    compact
                    variant="secondary"
                    onPress={() => onSave(s)}
                  />
                  <Button label="Full subject" compact variant="ghost" onPress={() => router.push('/learn/subjects')} />
                </View>
              </View>
            </View>
          );
        })}
      </Grid>
    </>
  );
}

function LiveShortsDesign() {
  const query = useLearnerShorts();
  const saveShort = useSaveLearnerShort();
  const [localSaved, setLocalSaved] = useState<Record<string, boolean>>({});
  const items = useMemo(() => query.data?.shorts ?? [], [query.data]);

  const savedIds = useMemo(() => {
    const set = new Set<string>(Object.keys(localSaved).filter((k) => localSaved[k]));
    for (const s of items) {
      if (s.saved) set.add(s.id);
    }
    return set;
  }, [localSaved, items]);

  const handleSave = (s: ShortItem) => {
    setLocalSaved((prev) => ({ ...prev, [s.id]: true }));
    saveShort.mutate(s.id, {
      onSuccess: () => toast(`${s.title} saved to your flashcards.`),
      onError: (err) => toast(err.message),
    });
  };

  return (
    <Screen title="Maple Shorts" subtitle="One idea in 60 seconds, from verified teachers" width="wide">
      {query.isPending && items.length === 0 ? <Loading label="Loading Maple Shorts" /> : null}
      {query.isError ? <ErrorText message={query.error.message} /> : null}
      {!query.isPending && !query.isError && items.length === 0 ? (
        <EmptyState icon="play" title="No shorts published yet" body="Short revision clips from verified teachers will appear here." />
      ) : null}
      {items.length > 0 ? <ShortsGrid items={items} savedIds={savedIds} onSave={handleSave} /> : null}
    </Screen>
  );
}

/** Inventory 23: 60-second revision clips from verified teachers. */
export default function ShortsScreen() {
  const mock = useMemo(() => mockData(), []);
  const [saved, setSaved] = useState<Record<string, boolean>>({});
  const savedSet = new Set(Object.keys(saved).filter((k) => saved[k]));
  return mock ? (
    <PreviewScreen title="Maple Shorts" subtitle="One idea in 60 seconds, from verified teachers">
      {(m) => (
        <ShortsGrid
          items={m.learner.shorts}
          savedIds={savedSet}
          onSave={(s) => {
            setSaved((prev) => ({ ...prev, [s.id]: true }));
            toast(`${s.title} saved to your flashcards.`);
          }}
        />
      )}
    </PreviewScreen>
  ) : <LiveShortsDesign />;
}

function makeStyles(t: Theme) {
  return StyleSheet.create({
    card: { borderRadius: Radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: t.border, backgroundColor: t.backgroundElement },
    video: { aspectRatio: 9 / 12, backgroundColor: t.sidebar, alignItems: 'center', justifyContent: 'center' },
    duration: { position: 'absolute', right: Spacing.two, bottom: Spacing.two, ...Type.caption, color: t.sidebarText },
    body: { padding: Spacing.three, gap: Spacing.one },
    subject: { ...Type.overline, color: t.accentText },
    title: { ...Type.bodyStrong, color: t.text },
    teacher: { ...Type.caption, color: t.textSecondary },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginTop: Spacing.two },
  });
}
