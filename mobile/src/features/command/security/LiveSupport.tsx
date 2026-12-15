/**
 * Maple Command › Security › Support & Escalations in real builds: the design's own desk (SupportDesk on a desk,
 * SupportPhone on a phone, each in the Command frame) on the Go API for the range chosen. A ticket is escalated, noted,
 * handed to the next on the team or closed by the signed-in admin and kept in its notes; View User lists the
 * requester's tickets; Export saves the tickets shown; refresh reloads the desk. While the desk loads, or when it
 * doesn't, the frame stays and says so.
 */
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { CmdHead, type CmdMe, CommandDesk, CommandPhone } from '@/features/command/kit/CommandFrame';
import { SupportDesk, type SupportLive, SupportPhone } from '@/features/command/views/SupportViews';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import { rangeDays } from './security-data';
import { LOAD_FAILED, useSupportActions, useSupportPage } from './support-api';
import { supportCsv, supportDesign } from './support-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };
const SEARCH = 'Search users, schools, tickets, or reference IDs...';
const SAVE_FAILED = 'Couldn’t save the file. Please try again.';

export function LiveSupport(_: { title?: string }) {
  const { wide } = useShell();
  const [range, setRange] = useState<string | null>(null);
  const q = useSupportPage(range ? rangeDays(range) : null);
  const me = useMe();
  const unread = useUnreadCount();
  const act = useSupportActions();
  const person: CmdMe = { name: me.data?.full_name ?? '', role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  const page = useMemo(() => (q.data ? supportDesign(q.data, API_URL) : null), [q.data]);
  const live = useMemo<SupportLive | null>(() => {
    if (!page) return null;
    return {
      escalate: (t, level) =>
        void act.escalate(t.id, level).then((r) => r && toast(level === 'L2' ? `${r.ref} escalated to L2: ${r.assignee} has it now.` : `${r.ref} escalated to Trust & Safety.`)),
      addNote: (t, note) => void act.note(t.id, note).then((r) => r && toast('Note added.')),
      reassign: (t) => void act.reassign(t.id).then((r) => r && toast(`${r.ref} reassigned to ${r.assignee}.`)),
      close: (t, resolution) => void act.close(t.id, resolution).then((r) => r && toast(`${r.ref} resolved. The resolution is kept with the ticket.`)),
      conversation: page.conversation,
      device: page.device,
      ip: page.ip,
      refresh: () => void q.refetch().then((r) => toast(r.isError ? LOAD_FAILED : 'Tickets refreshed.')),
      exportTickets: (rows) => {
        const file = `support-tickets-${new Date().toISOString().slice(0, 10)}.csv`;
        saveCsv(file, supportCsv(rows))
          .then(() => toast(`${file} saved with the ${rows.length} ticket${rows.length === 1 ? '' : 's'} shown.`))
          .catch(() => toast(SAVE_FAILED));
      },
      range: range ?? page.ranges[0],
      setRange,
    };
  }, [page, act, q, range]);
  if (page && live) {
    const c = { me: person, ranges: page.ranges, security: page.security };
    return wide ? <SupportDesk c={c} live={live} /> : <SupportPhone c={c} live={live} />;
  }
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message={LOAD_FAILED} />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading the support desk" />
  );
  return wide ? (
    <CommandDesk me={person} search={SEARCH} active="Security" sub="Support Escalations">
      <CmdHead
        icon="verified"
        section="Security"
        title="Support & Escalations"
        subtitle="Track, manage, and escalate user, teacher, school, and AI Copilot support requests with full visibility and SLA monitoring."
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
