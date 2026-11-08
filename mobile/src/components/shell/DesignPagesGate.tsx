/**
 * The app on the local design database (npm run web:design-db) waits here until the sample pages have
 * loaded from the database (lib/design-pages/store.ts), then draws: every sample page reads them, and
 * the bundle holds no copy of its own.
 */
import { type ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Maple, TypeScale } from '@/constants/maple';
import { API_URL } from '@/lib/api/client';
import { designPages, loadDesignPages } from '@/lib/design-pages/store';

export function DesignPagesGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(() => designPages() !== null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (ready) return;
    let live = true;
    loadDesignPages(API_URL).then(
      () => live && setReady(true),
      (e: unknown) => live && setError(e instanceof Error ? e.message : 'Could not load the sample pages.'),
    );
    return () => {
      live = false;
    };
  }, [ready]);
  if (ready) return children;
  return (
    <View style={s.center}>
      {error ? (
        <Text style={s.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : (
        <ActivityIndicator color={Maple.blue} size="large" accessibilityLabel="Loading the sample pages from the design database" />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: Maple.blueSoft },
  error: { ...TypeScale.body, maxWidth: 560, textAlign: 'center', color: Maple.errorText },
});
