/**
 * Maple Command › Trust & Safety in real builds: the design's own page (TrustHubDesk on a desk, TrustHubPhone on a
 * phone, each in the Command frame) on the hub from the Go API, with every control going to the API or saving what it
 * says. While the page loads, or when it doesn't, the frame stays and says so.
 */
import { useCallback, useMemo } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { CmdHead, type CmdMe, CommandDesk, CommandPhone } from '@/features/command/kit/CommandFrame';
import { mapleDocumentLink, mapleUser } from '@/features/command/trust-queue/trust-queue-api';
import { type CaseDetail, type HubDetail, type HubRow, type TrustHubData, TrustHubDesk, type TrustHubLive, TrustHubPhone } from '@/features/command/views/TrustHubViews';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { schoolDay } from '@/lib/format/dates';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import { useTrustHubActions, useTrustHubPage } from './trust-hub-api';
import { hubCsv, trustHubDesign } from './trust-hub-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };
const SEARCH = 'Search teachers, schools, students, incidents, or reference IDs...';
const SAVE_FAILED = 'Couldn’t save the file. Please try again.';
const OPEN_FAILED = 'Couldn’t open that document. Please try again.';

const slug = (tab: string) =>
  tab
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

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

function useLive(details: Readonly<Record<string, HubDetail>>, caseDetails: Readonly<Record<string, CaseDetail>>, refresh: () => void, reload: () => void): TrustHubLive {
  const postOf = useCallback((ref: string) => caseDetails[ref]?.postId ?? null, [caseDetails]);
  const act = useTrustHubActions(postOf);
  return useMemo<TrustHubLive>(
    () => ({
      ...act,
      details,
      caseDetails,
      refresh,
      openDocument: (a: HubRow, index: number) => {
        const doc = details[a.id]?.documents[index];
        const user = mapleUser(a.id);
        if (!doc) return;
        if (!doc.stored || user === null) {
          toast(`${doc.file} wasn’t uploaded, so there is nothing to open.`);
          return;
        }
        void openMapleDocument(user, index, reload);
      },
      exportTab: (tab, apps, cases) => {
        const name = `trust-and-safety-${slug(tab)}-${schoolDay(new Date())}.csv`;
        const rows = tab === 'Teacher Verification' ? `${apps.length} applications` : `${cases.length} cases`;
        saveCsv(name, hubCsv(tab, apps, cases, details))
          .then(() => toast(`${name} saved: ${rows}.`))
          .catch(() => toast(SAVE_FAILED));
      },
    }),
    [act, details, caseDetails, refresh, reload],
  );
}

export function LiveTrustHub(_: { title?: string }) {
  const { wide } = useShell();
  const q = useTrustHubPage();
  const me = useMe();
  const unread = useUnreadCount();
  const person: CmdMe = { name: me.data?.full_name ?? '', role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  const page = useMemo(() => (q.data ? trustHubDesign(q.data, API_URL) : null), [q.data]);
  const { refetch } = q;
  const refresh = useCallback(() => {
    void Promise.resolve(refetch()).then(() => toast('Queues refreshed.'));
  }, [refetch]);
  const reload = useCallback(() => void refetch(), [refetch]);
  const live = useLive(page?.details ?? {}, page?.caseDetails ?? {}, refresh, reload);
  if (page) {
    const c: TrustHubData = { me: person, ranges: page.ranges, trust: page.design };
    return wide ? <TrustHubDesk c={c} live={live} /> : <TrustHubPhone c={c} live={live} />;
  }
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load Trust & Safety." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading Trust & Safety" />
  );
  return wide ? (
    <CommandDesk me={person} search={SEARCH} active="Trust & Safety">
      <CmdHead title="Trust & Safety" subtitle="Ensure a safe, high-quality learning environment through AI-assisted review and human oversight." />
      {body}
    </CommandDesk>
  ) : (
    <CommandPhone me={person}>{body}</CommandPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
