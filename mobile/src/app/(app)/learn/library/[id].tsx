import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import type { Home } from '@/features/learner/home/HomeFrame';
import type { ReaderData } from '@/features/learner/reader/catalog';
import { readerFor } from '@/features/learner/reader/readerFor';
import { LiveOpenDesk, LiveOpenPhone, LiveReaderDesk, LiveReaderPhone } from '@/features/learner/reader/LiveReader';
import { READER_REF_WIDTH, READER_TRIM, ReaderDesk, ReaderPhone } from '@/features/learner/reader/ReaderViews';
import { useBookReader } from '@/features/learner/reader/useBookReader';
import { useLiveBook } from '@/features/learner/reader/live-api';
import { useLiveReading } from '@/features/learner/reader/useLiveReading';
import type { LiveBook } from '@/features/learner/reader/live-book';
import { useRecordProgress } from '@/lib/library/queries';
import { toast } from '@/lib/toast';
import { HomeCanvas } from '@/features/learner/home/HomeFrame';
import { mockData } from '@/lib/mock';
import { Maple } from '@/constants/maple';
import { PageScroll } from '@/components/shell/PageScroll';

function Missing() {
  return (
    <View style={styles.missing}>
      <Text style={styles.missingTitle}>We couldn’t find that book</Text>
      <Pressable onPress={() => router.replace('/learn/library')} accessibilityRole="link">
        <Text style={styles.backText}>Back to the library</Text>
      </Pressable>
    </View>
  );
}

/** Digital Library › any book or resource (`/learn/library/[id]`): read, highlight, take notes, listen and check understanding. */
export default function LibraryReaderScreen() {
  const mock = useMemo(() => mockData(), []);
  const { id } = useLocalSearchParams<{ id: string }>();
  if (!mock) return typeof id === 'string' && id ? <LiveReader key={id} id={id} /> : <Missing />;
  const r = typeof id === 'string' ? readerFor(mock, id) : null;
  if (!r) return <Missing />;
  return <ReaderView key={r.book.id} r={r} h={mock.learner.learnerHome} />;
}

/**
 * A real build: the library item from the API in the reader's design. A book Maple holds is read inside
 * the reader as pages that scroll (recording the visit and the learner's page); a web address opens from
 * the reader's button and records a visit. Mark as Completed records it finished.
 */
function LiveReader({ id }: { id: string }) {
  const { pending, error, missing, book, retry } = useLiveBook(id);
  if (missing) return <Missing />;
  if (pending) return <Loading label="Loading the book" />;
  if (error || !book) {
    return (
      <Screen back title="Digital Library">
        <ErrorText message={error?.message ?? 'Could not load this book.'} />
        <Button label="Try again" variant="secondary" onPress={retry} />
      </Screen>
    );
  }
  return <LiveReaderView b={book} />;
}

function LiveReaderView({ b }: { b: LiveBook }) {
  const { wide } = useShell();
  const record = useRecordProgress();
  const reading = useLiveReading(b);
  const open = async () => {
    if (!b.href) return;
    // A visit, with no progress of its own (completion never goes down), keeping the learner's place.
    record.mutate({ item: b.id, completion: 0, position: b.lastPosition, new_visit: true });
    try {
      await Linking.openURL(b.href);
    } catch {
      toast('Could not open this on this device.');
    }
  };
  const complete = () =>
    record.mutate(
      { item: b.id, completion: 100, position: b.lastPosition },
      { onSuccess: () => toast('Marked as completed in your library.'), onError: (e) => toast(e.message) },
    );
  const props = { b, onOpen: () => void open(), onComplete: complete, saving: record.isPending };
  // A book Maple holds fills the screen and scrolls its own pages; a web address keeps its page.
  if (reading) return wide ? <LiveReaderDesk {...props} reading={reading} /> : <LiveReaderPhone {...props} reading={reading} />;
  if (!wide) return <LiveOpenPhone {...props} />;
  return (
    <PageScroll style={styles.bg}>
      <HomeCanvas refWidth={READER_REF_WIDTH} trim={READER_TRIM}>
        <LiveOpenDesk {...props} />
      </HomeCanvas>
    </PageScroll>
  );
}

function ReaderView({ r, h }: { r: ReaderData; h: Home }) {
  const x = useBookReader(r);
  const { wide } = useShell();
  if (!wide) return <ReaderPhone x={x} h={h} />;
  return (
    <PageScroll style={styles.bg}>
      <HomeCanvas refWidth={READER_REF_WIDTH} trim={READER_TRIM}>
        <ReaderDesk x={x} h={h} />
      </HomeCanvas>
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  bg: { backgroundColor: Maple.blueSoft },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  missingTitle: { fontSize: 20, fontWeight: '800', color: Maple.navy },
  backText: { fontSize: 15, fontWeight: '600', color: Maple.blue },
});
