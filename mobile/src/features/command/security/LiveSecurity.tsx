/**
 * Maple Command › Security in real builds: the design's own dashboard (SecurityDesk on a desk, SecurityPhone on a
 * phone, each in the Command frame) on the Go API for the range chosen, with every control going to the API or saving
 * what it holds. While the page loads, or when it doesn't, the frame stays and says so.
 */
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { CmdHead, type CmdMe, CommandDesk, CommandPhone } from '@/features/command/kit/CommandFrame';
import { SecurityDesk, type SecurityLive, SecurityPhone } from '@/features/command/views/SecurityViews';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import { LOAD_FAILED, useSecurityActions, useSecurityPage } from './security-api';
import { rangeDays, ranAtLabel, securityCsv, securityDesign } from './security-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };
const SEARCH = 'Search users, schools, incidents, audit logs, or reference IDs...';
const SAVE_FAILED = 'Couldn’t save the file. Please try again.';

export function LiveSecurity(_: { title?: string }) {
  const { wide } = useShell();
  const [range, setRange] = useState<string | null>(null);
  const q = useSecurityPage(range ? rangeDays(range) : null);
  const me = useMe();
  const unread = useUnreadCount();
  const act = useSecurityActions();
  const person: CmdMe = { name: me.data?.full_name ?? '', role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  const page = useMemo(() => (q.data ? securityDesign(q.data, API_URL) : null), [q.data]);
  const { refetch } = q;
  const refresh = useCallback(() => {
    void Promise.resolve(refetch()).then(() => toast('Security signals refreshed.'));
  }, [refetch]);
  const ranAt = q.data ? ranAtLabel(q.data.last_run, q.data.as_of, new Date()) : '';
  const live = useMemo<SecurityLive | null>(() => {
    if (!page) return null;
    return {
      range: range ?? page.ranges[0],
      setRange,
      refresh,
      exportReport: () => {
        const name = `security-report-${new Date().toISOString().slice(0, 10)}.csv`;
        saveCsv(name, securityCsv(page.security, ranAt))
          .then(() => toast(`${name} saved.`))
          .catch(() => toast(SAVE_FAILED));
      },
      advance: (id, note) => void act.advance(id, note),
      runAudit: () => void act.runAudit(),
      ranAt,
    };
  }, [page, range, refresh, act, ranAt]);
  if (page && live) {
    const c = { me: person, ranges: page.ranges, security: page.security };
    return wide ? <SecurityDesk c={c} live={live} /> : <SecurityPhone c={c} live={live} />;
  }
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message={LOAD_FAILED} />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading the Security dashboard" />
  );
  return wide ? (
    <CommandDesk me={person} search={SEARCH} active="Security" sub="Security Dashboard">
      <CmdHead
        icon="shield"
        section="Security"
        title="Security Incidents, RLS Tenant Audit & Escalations"
        subtitle="Privileged admin actions, cross-tenant security alerts, data-retention and erasure requests, and escalated AI Copilot tickets."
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
