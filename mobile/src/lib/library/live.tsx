/**
 * The designed Digital Library on the API, for learners: the items they can see, their unfinished
 * reading, what their teachers set and their shelf, with the design's hero photo and its subject and
 * My Library pictures.
 */
import { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { ErrorText } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { API_URL } from '@/lib/api/client';

import type { LibraryHub } from './hub';
import { libraryHubFrom } from './hub-from-api';
import { useAssignedReading, useContinue, useLibrary, useLibraryShelf } from './queries';

const HERO = require('@/assets/images/library-hero.jpg') as number;
const SCIENCE = require('@/assets/images/mock/lib-subj-science.png') as number;
const SOCIAL = require('@/assets/images/mock/lib-subj-social.png') as number;
/** The design's pictures for the subjects it shows; any other subject keeps its icon. */
const SUBJECT_ART: Readonly<Record<string, number>> = {
  Mathematics: require('@/assets/images/mock/lib-subj-math.png') as number,
  English: require('@/assets/images/mock/lib-subj-english.png') as number,
  Biology: SCIENCE,
  Physics: SCIENCE,
  Chemistry: SCIENCE,
  'Integrated Science': SCIENCE,
  Geography: SOCIAL,
  History: SOCIAL,
  'Social Studies': SOCIAL,
  ICT: require('@/assets/images/mock/lib-subj-ict.png') as number,
  'Religious Education': require('@/assets/images/mock/lib-subj-re.png') as number,
};
/** The design's pictures for the side card's My Books, Bookmarks, Notes & Highlights and Recently Viewed. */
const MY_ART: Readonly<Record<string, number>> = {
  'My Books': require('@/assets/images/mock/lib-my-1.png') as number,
  Bookmarks: require('@/assets/images/mock/lib-my-2.png') as number,
  'Notes & Highlights': require('@/assets/images/mock/lib-my-3.png') as number,
  'Recently Viewed': require('@/assets/images/mock/lib-my-4.png') as number,
};

function withArt(hub: LibraryHub): LibraryHub {
  return {
    ...hub,
    hero: HERO,
    subjects: hub.subjects.map((s) => ({ ...s, icon: SUBJECT_ART[s.name] ?? s.icon })),
    myLibrary: hub.myLibrary.map((m) => ({ ...m, icon: MY_ART[m.title] ?? m.icon })),
  };
}

export function useLiveLibraryHub(): { pending: boolean; error: Error | null; hub: LibraryHub | null } {
  const items = useLibrary('');
  const unfinished = useContinue(true);
  const assigned = useAssignedReading();
  const shelf = useLibraryShelf();
  const queries = [items, unfinished, assigned, shelf];
  const hub = useMemo(
    () =>
      items.data && unfinished.data && assigned.data && shelf.data
        ? withArt(libraryHubFrom({ items: items.data, continueReading: unfinished.data, assigned: assigned.data, shelf: shelf.data, apiBase: API_URL }))
        : null,
    [items.data, unfinished.data, assigned.data, shelf.data],
  );
  return { pending: queries.some((q) => q.isPending), error: queries.find((q) => q.error)?.error ?? null, hub };
}

/** While the library loads, or if it can't. */
export function LibraryStatus({ pending, error }: { pending: boolean; error: Error | null }) {
  return (
    <View style={styles.center}>
      {pending ? <ActivityIndicator color={Maple.blue} size="large" accessibilityLabel="Loading the library" /> : <ErrorText message={error?.message ?? 'Could not load the library.'} />}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16, backgroundColor: Maple.blueSoft },
});
