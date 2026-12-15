/**
 * Maple Command › Institutions & School Onboarding Pipeline in real builds: the design's own page (InstitutionsDesk
 * on a desk, InstitutionsPhone on a phone, each in the Command frame) on the schools from the Go API, with every
 * control going to the API. While the page loads, or when it doesn't, the frame stays and says so.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { monthRanges } from '@/features/command/invoices/invoices-data';
import { CmdHead, type CmdMe, CommandDesk, CommandPhone } from '@/features/command/kit/CommandFrame';
import { type InstitutionsData, InstitutionsDesk, type InstitutionsLive, InstitutionsPhone } from '@/features/command/views/InstitutionsViews';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import { useInstitutionActions, useInstitutionsPage } from './institutions-api';
import { institutionsCsv, institutionsDesign } from './institutions-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };
const SEARCH = 'Search schools, contacts, regions, or reference numbers...';

function useLive(today: string): InstitutionsLive {
  const act = useInstitutionActions();
  return useMemo<InstitutionsLive>(
    () => ({
      ...act,
      exportRows: (rows) => {
        saveCsv(`maple-schools-${today}.csv`, institutionsCsv(rows))
          .then(() => toast(`Schools exported: ${rows.length} school${rows.length === 1 ? '' : 's'} (CSV).`))
          .catch(() => toast('Couldn’t save the export. Please try again.'));
      },
    }),
    [act, today],
  );
}

export function LiveInstitutions(_: { title?: string }) {
  const { wide } = useShell();
  const q = useInstitutionsPage();
  const me = useMe();
  const unread = useUnreadCount();
  const person: CmdMe = { name: me.data?.full_name ?? '', role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  const design = useMemo(() => (q.data ? institutionsDesign(q.data) : null), [q.data]);
  const live = useLive(q.data?.as_of ?? '');
  if (design && q.data) {
    const c: InstitutionsData = { me: person, ranges: monthRanges(q.data.as_of), institutions: design };
    return wide ? <InstitutionsDesk c={c} live={live} /> : <InstitutionsPhone c={c} live={live} />;
  }
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load the schools." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading the schools" />
  );
  return wide ? (
    <CommandDesk me={person} search={SEARCH} active="Institutions">
      <CmdHead
        icon="building"
        title="Institutions & School Onboarding Pipeline"
        subtitle="Monitor registered schools, identify bottom-up opportunities, manage enterprise contracts and track tenant growth."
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
