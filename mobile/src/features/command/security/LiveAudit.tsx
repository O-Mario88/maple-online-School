/**
 * Maple Command › Security › Audit Logs in real builds: the design's own log (AuditDesk on a desk, AuditPhone on a
 * phone, each in the Command frame) on the Go API for the range chosen. The log comes masked; seeing it unmasked and
 * exporting it each record the admin's reason in the log first, the export is saved masked, and the integrity check
 * recomputes the stored chain. While the log loads, or when it doesn't, the frame stays and says so.
 */
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { CmdHead, type CmdMe, CommandDesk, CommandPhone } from '@/features/command/kit/CommandFrame';
import { AuditDesk, type AuditLive, AuditPhone } from '@/features/command/views/AuditViews';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import { LOAD_FAILED, useAuditActions, useAuditPage } from './audit-api';
import { auditCsv, auditDesign, integrityLine } from './audit-data';
import type { AuditApi } from './audit-sample';
import { rangeDays } from './security-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };
const SEARCH = 'Search users, schools, incidents, audit logs, or reference IDs...';
const SAVE_FAILED = 'Couldn’t save the file. Please try again.';

export function LiveAudit(_: { title?: string }) {
  const { wide } = useShell();
  const [range, setRange] = useState<string | null>(null);
  const days = range ? rangeDays(range) : null;
  const q = useAuditPage(days);
  const [unmasked, setUnmasked] = useState<AuditApi | null>(null);
  const [integrity, setIntegrity] = useState('');
  const me = useMe();
  const unread = useUnreadCount();
  const act = useAuditActions();
  const name = me.data?.full_name ?? '';
  const person: CmdMe = { name, role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  const data = unmasked ?? q.data;
  const page = useMemo(() => (data ? auditDesign(data, API_URL) : null), [data]);
  const live = useMemo<AuditLive | null>(() => {
    if (!page) return null;
    return {
      events: page.events,
      unmasked: unmasked !== null,
      reveal: (reason) => void act.reveal(days, reason).then((p) => p && setUnmasked(p)),
      mask: () => setUnmasked(null),
      exportLogs: (reason, rows) =>
        void act.recordExport(reason, rows.length).then((ok) => {
          if (!ok) return;
          const file = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
          saveCsv(file, auditCsv(rows, { by: name || 'A Maple admin', at: new Date(), reason }))
            .then(() => toast(`${file} saved, masked and marked with your name. The export is in the log.`))
            .catch(() => toast(SAVE_FAILED));
        }),
      verify: () =>
        void act.verify().then((check) => {
          if (!check) return;
          const said = integrityLine(check);
          setIntegrity(said.banner);
          toast(said.toast);
        }),
      integrity,
      recordFor: (e) => page.records.get(e.id) ?? null,
      agentFor: (e) => page.agents.get(e.id) ?? '',
      range: range ?? page.ranges[0],
      setRange: (r) => {
        setUnmasked(null);
        setRange(r);
      },
    };
  }, [page, unmasked, act, days, name, integrity, range]);
  if (page && live) {
    const c = { me: person, ranges: page.ranges, security: page.security };
    return wide ? <AuditDesk c={c} live={live} /> : <AuditPhone c={c} live={live} />;
  }
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message={LOAD_FAILED} />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading the audit log" />
  );
  return wide ? (
    <CommandDesk me={person} search={SEARCH} active="Security" sub="Audit Logs">
      <CmdHead icon="verified" section="Security" title="Audit Logs" subtitle="Complete, immutable record of all privileged actions, data access, and system events across the platform." />
      {body}
    </CommandDesk>
  ) : (
    <CommandPhone me={person}>{body}</CommandPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
