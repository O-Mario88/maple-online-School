/**
 * Maple Command › Security › Data Requests in real builds: the design's own register (DataRequestsDesk on a desk,
 * DataRequestsPhone on a phone, each in the Command frame) on the Go API for the range chosen. A request is verified,
 * approved, rejected with a reason or sent back for more information by the signed-in admin, kept with their name and
 * linked into the audit log; Export saves the requests shown; refresh reloads the register. Nothing here emails the
 * requester or produces their data: the toasts say what was recorded. While the register loads, or when it doesn't,
 * the frame stays and says so.
 */
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { CmdHead, type CmdMe, CommandDesk, CommandPhone } from '@/features/command/kit/CommandFrame';
import { DataRequestsDesk, DataRequestsPhone, type RequestsLive } from '@/features/command/views/DataRequestViews';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import { LOAD_FAILED, type RequestAnswer, useRequestActions, useRequestsPage } from './requests-api';
import { requestsCsv, requestsDesign } from './requests-data';
import { rangeDays } from './security-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };
const SEARCH = 'Search users, schools, incidents, data requests, or reference IDs...';
const SAVE_FAILED = 'Couldn’t save the file. Please try again.';

/** What an approval recorded, said as it is: no message or file leaves Maple from here. */
function approved(r: RequestAnswer): string {
  if (r.status === 'Processing') return `${r.ref}: deletion approved and in processing. Kept by law: ${r.retained.join(', ') || 'nothing'}.`;
  if (r.link_expires) return `${r.ref} approved. Its download window closes ${new Date(r.link_expires).toUTCString().slice(5, 22)} UTC. No email was sent.`;
  return `${r.ref} approved and completed.`;
}

export function LiveDataRequests(_: { title?: string }) {
  const { wide } = useShell();
  const [range, setRange] = useState<string | null>(null);
  const q = useRequestsPage(range ? rangeDays(range) : null);
  const me = useMe();
  const unread = useUnreadCount();
  const act = useRequestActions();
  const person: CmdMe = { name: me.data?.full_name ?? '', role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  const page = useMemo(() => (q.data ? requestsDesign(q.data, API_URL) : null), [q.data]);
  const live = useMemo<RequestsLive | null>(() => {
    if (!page) return null;
    return {
      approve: (r) => void act.approve(r.id).then((a) => a && toast(approved(a))),
      reject: (r, reason) => void act.reject(r.id, reason).then((a) => a && toast(`${a.ref} rejected. Your reason is kept with the request and in the audit log.`)),
      moreInfo: (r, note) => void act.info(r.id, note).then((a) => a && toast(`${a.ref} is under review. Your note is kept with the request; no email was sent.`)),
      verify: (r, what) =>
        void act.verify(r.id, what).then((a) => a && toast(what === 'identity' ? `${r.name}'s identity is marked verified by you.` : `${r.name} is marked verified as parent or guardian by you.`)),
      exportRequests: (rows) => {
        const file = `data-requests-${new Date().toISOString().slice(0, 10)}.csv`;
        saveCsv(file, requestsCsv(rows))
          .then(() => toast(`${file} saved with the ${rows.length} request${rows.length === 1 ? '' : 's'} shown.`))
          .catch(() => toast(SAVE_FAILED));
      },
      refresh: () => void q.refetch().then((r) => toast(r.isError ? LOAD_FAILED : 'Requests refreshed.')),
      range: range ?? page.ranges[0],
      setRange,
    };
  }, [page, act, q, range]);
  if (page && live) {
    const c = { me: person, ranges: page.ranges, security: page.security };
    return wide ? <DataRequestsDesk c={c} live={live} /> : <DataRequestsPhone c={c} live={live} />;
  }
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message={LOAD_FAILED} />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading the data requests" />
  );
  return wide ? (
    <CommandDesk me={person} search={SEARCH} active="Security" sub="Data Requests">
      <CmdHead
        icon="doc"
        section="Security"
        title="Data Requests"
        subtitle="Manage user data access, export, deletion, and other privacy requests (GDPR, local data protection, and platform policies)."
      />
      {body}
    </CommandDesk>
  ) : (
    <CommandPhone me={person}>{body}</CommandPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
