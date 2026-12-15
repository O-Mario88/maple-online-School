/**
 * Maple Command › Finance › Revenue Recognition & Deferred Revenue in real builds: renders the
 * approved RecognitionDesk / RecognitionPhone inside the finance frame on live Go API data.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { FinDesk, type FinMe, FinPhone } from '@/features/command/finance/FinKit';
import {
  RECOGNITION_PROMO,
  RECOGNITION_SEARCH,
  type RecognitionData,
  RecognitionDesk,
  type RecognitionLive,
  RecognitionPhone,
} from '@/features/command/finance/RecognitionViews';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import { useMapleRecognition, useRecognitionActions } from './recognition-api';
import { recognitionBooks, recognitionCsv } from './recognition-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };

function useLive(today: string): RecognitionLive {
  const act = useRecognitionActions();
  return useMemo<RecognitionLive>(
    () => ({
      ...act,
      exportRows: (rows) => {
        saveCsv(`maple-revenue-recognition-${today}.csv`, recognitionCsv(rows, today)).catch(() =>
          toast('Couldn’t save the export. Please try again.'),
        );
      },
    }),
    [act, today],
  );
}

export function LiveRecognition(_: { title?: string }) {
  const { wide } = useShell();
  const q = useMapleRecognition();
  const me = useMe();
  const unread = useUnreadCount();
  const person: FinMe = {
    name: me.data?.full_name ?? '',
    role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff',
    notifications: unread.data ?? 0,
  };
  const revenue = useMemo(() => (q.data ? recognitionBooks(q.data, API_URL) : null), [q.data]);
  const live = useLive(revenue?.TODAY ?? '');

  if (revenue) {
    const c: RecognitionData = { platformFinance: { me: person, revenue } };
    return wide ? <RecognitionDesk c={c} live={live} /> : <RecognitionPhone c={c} live={live} />;
  }

  const frame = { platformFinance: { me: person } };
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load revenue recognition." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading revenue recognition" />
  );

  return wide ? (
    <FinDesk c={frame} sub="Revenue Recognition" search={RECOGNITION_SEARCH} promo={RECOGNITION_PROMO}>
      {body}
    </FinDesk>
  ) : (
    <FinPhone c={frame} title="Revenue Recognition" subtitle="Cash received versus revenue earned.">
      {body}
    </FinPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
