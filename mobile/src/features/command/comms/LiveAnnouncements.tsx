/**
 * Maple Command › Communications › Announcements in real builds: renders the approved
 * AnnouncementsDesk / AnnouncementsPhone inside CommandDesk on live Go API + PostgreSQL data.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { type CmdMe, CommandDesk, CommandPhone } from '@/features/command/kit/CommandFrame';
import {
  type AnnouncementsData,
  AnnouncementsDesk,
  type AnnouncementsLive,
  AnnouncementsPhone,
  COMMS_SEARCH,
} from '@/features/command/views/CommsAnnouncements';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import { useAnnouncementActions, useMapleAnnouncements } from './publish-api';
import { announcementAttachmentCsv, announcementsBooks, announcementsCsv } from './publish-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };

export function LiveAnnouncements(_: { title?: string }) {
  const { wide } = useShell();
  const q = useMapleAnnouncements();
  const act = useAnnouncementActions();
  const me = useMe();
  const unread = useUnreadCount();
  const person: CmdMe = {
    name: me.data?.full_name ?? '',
    role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff',
    notifications: unread.data ?? 0,
  };
  const mapped = useMemo(() => (q.data ? announcementsBooks(q.data, API_URL) : null), [q.data]);
  const live = useMemo<AnnouncementsLive | undefined>(() => {
    if (!mapped) return undefined;
    return {
      create: act.create,
      edit: act.edit,
      publish: act.publish,
      schedule: act.schedule,
      archive: act.archive,
      duplicate: act.duplicate,
      downloadAttachment: (a) => {
        const name = (a.attachment?.name ?? 'attachment').toLowerCase().replace(/[^a-z0-9]+/g, '-');
        saveCsv(`${name}.csv`, announcementAttachmentCsv(a)).catch(() => toast('Couldn’t download attachment. Please try again.'));
      },
      exportList: () => {
        saveCsv('maple-announcements.csv', announcementsCsv(mapped.comms.announcements)).catch(() => toast('Couldn’t export announcements. Please try again.'));
      },
    };
  }, [mapped, act]);

  if (mapped && live) {
    const c: AnnouncementsData = {
      me: person,
      ranges: mapped.ranges,
      comms: mapped.comms,
    };
    return wide ? <AnnouncementsDesk c={c} live={live} /> : <AnnouncementsPhone c={c} live={live} />;
  }

  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load announcements." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading announcements" />
  );

  return wide ? (
    <CommandDesk me={person} search={COMMS_SEARCH} active="Communications" sub="Announcements">
      {body}
    </CommandDesk>
  ) : (
    <CommandPhone me={person}>{body}</CommandPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
