/**
 * The designed Digital Library on the API, for learners: the items they can see, their unfinished
 * reading, what their teachers set and their shelf.
 */
import { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, ErrorText } from '@/components/ui';
import { Maple, Space, TypeScale } from '@/constants/maple';
import { API_URL } from '@/lib/api/client';

import type { LibraryHub } from './hub';
import { libraryHubFrom } from './hub-from-api';
import { useAssignedReading, useContinue, useLibrary, useLibraryShelf } from './queries';

export function useLiveLibraryHub(): { pending: boolean; error: Error | null; hub: LibraryHub | null; retry: () => void } {
  const items = useLibrary('');
  const unfinished = useContinue(true);
  const assigned = useAssignedReading();
  const shelf = useLibraryShelf();
  const queries = [items, unfinished, assigned, shelf];
  const hub = useMemo(
    () =>
      items.data && unfinished.data && assigned.data && shelf.data
        ? libraryHubFrom({ items: items.data, continueReading: unfinished.data, assigned: assigned.data, shelf: shelf.data, apiBase: API_URL })
        : null,
    [items.data, unfinished.data, assigned.data, shelf.data],
  );
  const retry = () => {
    for (const q of queries) if (q.error) void q.refetch();
  };
  return { pending: queries.some((q) => q.isPending), error: queries.find((q) => q.error)?.error ?? null, hub, retry };
}

/** What fetch throws when a request never reaches the server, on the web (Chrome, Safari, Firefox) and in React Native. */
const NO_CONNECTION = /network request failed|failed to fetch|load failed|networkerror/i;

/** Whether the library failed because the device has no connection, rather than an answer from the server. */
export function connectionLost(error: Error | null, online: boolean | undefined): boolean {
  if (!error) return false;
  return online === false || NO_CONNECTION.test(error.message);
}

/** The browser's own view of the connection; React Native has none, so its failed request decides. */
const browserOnline = (): boolean | undefined => (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' ? navigator.onLine : undefined);

interface LibraryStatusProps {
  pending: boolean;
  error: Error | null;
  onRetry: () => void;
}

/** While the library loads, or if it can't: offline says so, and either way the learner can try again. */
export function LibraryStatus({ pending, error, onRetry }: LibraryStatusProps) {
  if (pending) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={Maple.blue} size="large" accessibilityLabel="Loading the library" />
      </View>
    );
  }
  const offline = connectionLost(error, browserOnline());
  return (
    <View style={styles.center}>
      {offline ? (
        <View style={styles.offline}>
          <Icon name="wifi" size={28} color={Maple.secondary} />
          <Text style={styles.title} accessibilityRole="header">
            You’re offline
          </Text>
          <Text style={styles.body}>Connect to the internet to open the library. Your place in every book is kept in your account, so you can carry on from any device.</Text>
        </View>
      ) : (
        <ErrorText message={error?.message ?? 'Could not load the library.'} />
      )}
      <Button label="Try again" variant="secondary" onPress={onRetry} />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Space.md, padding: Space.md, backgroundColor: Maple.blueSoft },
  offline: { maxWidth: 420, alignItems: 'center', gap: Space.xs },
  title: { ...TypeScale.sectionTitle, color: Maple.navy, textAlign: 'center' },
  body: { ...TypeScale.body, color: Maple.body, textAlign: 'center' },
});
