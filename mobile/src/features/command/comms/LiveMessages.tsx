/**
 * Maple Command › Communications › Messages in real builds: the design's own inbox (MessagesDesk on a desk,
 * MessagesPhone on a phone, each in the Command frame) on the Go API for the range chosen. A conversation is started,
 * written in, reacted to, read, archived, muted for the signed-in admin, or given a task or a meeting, each kept by the
 * API. Calls, adding people, attachments and further filters aren't connected yet, and the page says so; a meeting is
 * booked without sending invitations or a call link. While the inbox loads, or when it doesn't, the frame stays and
 * says so.
 */
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { CmdHead, type CmdMe, CommandDesk, CommandPhone } from '@/features/command/kit/CommandFrame';
import { rangeDays } from '@/features/command/security/security-data';
import { MessagesDesk, type MessagesLive, MessagesPhone } from '@/features/command/views/CommsMessages';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { useUnreadCount } from '@/lib/inbox/queries';

import { LOAD_FAILED, useMessageActions, useMessagesPage } from './messages-api';
import { messagesDesign } from './messages-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };
const SEARCH = 'Search users, schools, classes, messages, or reference IDs...';

/** "Oct 27, 10:00 AM", as the meeting's line in Events says it. */
const meetingWhen = (at: string) =>
  new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Kampala' });

export function LiveMessages(_: { title?: string; subtitle?: string }) {
  const { wide } = useShell();
  const [range, setRange] = useState<string | null>(null);
  const q = useMessagesPage(range ? rangeDays(range) : null);
  const me = useMe();
  const unread = useUnreadCount();
  const act = useMessageActions();
  const name = me.data?.full_name ?? '';
  const person: CmdMe = { name, role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  const page = useMemo(() => (q.data ? messagesDesign(q.data, API_URL, name) : null), [q.data, name]);
  const live = useMemo<MessagesLive | null>(() => {
    if (!page) return null;
    return {
      send: (t, body) => act.write(t.id, body).then(Boolean),
      react: (t, m, emoji) => void act.react(t.id, Number(m.id), emoji),
      read: (t) => void act.read(t.id),
      start: (text) => act.start(text).then((a) => a?.ref ?? null),
      archive: (t, archived) => act.archive(t.id, archived).then(Boolean),
      mute: (t, muted) => act.mute(t.id, muted).then(Boolean),
      task: (t, body) => act.task(t.id, body).then(Boolean),
      meet: (t) => act.meet(t.id).then((a) => (a ? `${meetingWhen(a.starts_at)} (${a.minutes} min)` : null)),
      range: range ?? page.ranges[0],
      setRange,
    };
  }, [page, act, range]);
  if (page && live) {
    const c = { me: person, ranges: page.ranges, comms: page.comms };
    return wide ? <MessagesDesk c={c} live={live} /> : <MessagesPhone c={c} live={live} />;
  }
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message={LOAD_FAILED} />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading the messages" />
  );
  return wide ? (
    <CommandDesk me={person} search={SEARCH} active="Communications" sub="Messages">
      <CmdHead
        icon="chat"
        section="Communications"
        title="Communications"
        subtitle="Manage conversations, announcements, and notifications across teachers, students, parents, and schools."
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
