/**
 * The designed Digital Library on the API, for learners: the items they can see, their unfinished
 * reading and what their teachers set, with the library's real hero photo.
 */
import { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { ErrorText } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { API_URL } from '@/lib/api/client';

import type { LibraryHub } from './hub';
import { libraryHubFrom } from './hub-from-api';
import { useAssignedReading, useContinue, useLibrary } from './queries';

const HERO = require('@/assets/images/library-hero.jpg') as number;

export function useLiveLibraryHub(): { pending: boolean; error: Error | null; hub: LibraryHub | null } {
  const items = useLibrary('');
  const unfinished = useContinue(true);
  const assigned = useAssignedReading();
  const queries = [items, unfinished, assigned];
  const hub = useMemo(
    () =>
      items.data && unfinished.data && assigned.data
        ? { ...libraryHubFrom({ items: items.data, continueReading: unfinished.data, assigned: assigned.data, apiBase: API_URL }), hero: HERO }
        : null,
    [items.data, unfinished.data, assigned.data],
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
