/**
 * Maple Command › AI-assisted Trust, Safety & Teacher Verification Queue in real builds: the design's own page
 * (TrustQueueDesk on a desk, TrustQueuePhone on a phone, each in the Command frame) on the queue from the Go API, with
 * every control going to the API or saving what it says. While the page loads, or when it doesn't, the frame stays and
 * says so.
 */
import { useCallback, useMemo } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { CmdHead, type CmdMe, CommandDesk, CommandPhone } from '@/features/command/kit/CommandFrame';
import { type QueueRow, type TrustQueueData, TrustQueueDesk, type TrustQueueLive, TrustQueuePhone } from '@/features/command/views/TrustQueueViews';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { schoolDay } from '@/lib/format/dates';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import { mapleDocumentLink, mapleUser, useTrustQueueActions, useTrustQueuePage } from './trust-queue-api';
import { queueCsv, trustQueueDesign } from './trust-queue-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };
const SEARCH = 'Search teachers, schools, applications, or reference numbers...';
const SAVE_FAILED = 'Couldn’t save the file. Please try again.';
const OPEN_FAILED = 'Couldn’t open that document. Please try again.';

/** Opens a paper, then reads the page again: it says which papers somebody has opened. */
async function openMapleDocument(user: number, index: number, reload: () => void) {
  try {
    const link = await mapleDocumentLink(user, index);
    if (!link) return toast(OPEN_FAILED);
    await Linking.openURL(link);
    reload();
  } catch {
    toast(OPEN_FAILED);
  }
}

function useLive(details: TrustQueueLive['details'], reload: () => void): TrustQueueLive {
  const act = useTrustQueueActions();
  return useMemo<TrustQueueLive>(
    () => ({
      ...act,
      details,
      openDocument: (a: QueueRow, index: number) => {
        const doc = details[a.id]?.documents[index];
        const user = mapleUser(a.id);
        if (!doc) return;
        if (!doc.stored || user === null) {
          toast(`Maple kept the AI pre-screen’s result for ${doc.file}, not the file itself.`);
          return;
        }
        void openMapleDocument(user, index, reload);
      },
      exportQueue: (rows, all) => {
        const name = `verification-queue-${schoolDay(new Date())}.csv`;
        saveCsv(name, queueCsv(rows, all))
          .then(() => toast(`${name} saved: ${rows.length} applications.`))
          .catch(() => toast(SAVE_FAILED));
      },
    }),
    [act, details, reload],
  );
}

export function LiveTrustQueue(_: { title?: string }) {
  const { wide } = useShell();
  const q = useTrustQueuePage();
  const me = useMe();
  const unread = useUnreadCount();
  const person: CmdMe = { name: me.data?.full_name ?? '', role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  const page = useMemo(() => (q.data ? trustQueueDesign(q.data, API_URL) : null), [q.data]);
  const { refetch } = q;
  const reload = useCallback(() => void refetch(), [refetch]);
  const live = useLive(page?.details ?? {}, reload);
  if (page && page.design.queue.length > 0) {
    const c: TrustQueueData = { me: person, trust: page.design };
    return wide ? <TrustQueueDesk c={c} live={live} /> : <TrustQueuePhone c={c} live={live} />;
  }
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load the verification queue." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : page ? (
    <ErrorText message="No teacher applications are waiting." />
  ) : (
    <Loading label="Loading the verification queue" />
  );
  return wide ? (
    <CommandDesk me={person} search={SEARCH} active="Trust & Safety" sub="Verification Queue">
      <CmdHead title="Trust, Safety & Teacher Verification Queue" subtitle="Review AI pre-screened teacher applications, subject quality, copyright checks and safeguarding alerts." />
      {body}
    </CommandDesk>
  ) : (
    <CommandPhone me={person}>{body}</CommandPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
