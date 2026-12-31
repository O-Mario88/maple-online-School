/**
 * School admin › Rosters in real builds: the design's own Roster Manager (RosterDesk on a desk, RosterPhone on a
 * phone, each in the school-admin frame) on the school's imports from the Go API. Every control goes to the API or
 * saves the file it names. While the page loads, or when it doesn't, the frame stays and says so.
 */
import { useMemo, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { RosterDesk, type RosterLive, RosterPhone } from '@/features/school/admin/RosterViews';
import { SchoolLearnersCard } from '@/features/school/admin/SchoolLearners';
import { AdminDesk, AdminPhone, PageHead } from '@/features/school/kit/AdminKit';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { saveFile } from '@/lib/files/save-file';
import { useUnreadCount } from '@/lib/inbox/queries';
import { pickUpload } from '@/lib/pick-file';
import { admissionsSchools, type SchoolRef } from '@/lib/roles';
import { adminMe } from '@/lib/school/admin-me';
import { badgeSheetHtml } from '@/lib/school/badge-sheet';
import { claimCardsHtml } from '@/lib/school/claim-cards';
import { type NewBadge, useSchoolLearners } from '@/lib/school/learners';
import { audienceKey, errorsCsv, importHistory, rosterDesign, templateCsv } from '@/lib/school/roster-import';
import { type Outcome, useRosterActions, useRosterPage } from '@/lib/school/roster-import-queries';
import { toast } from '@/lib/toast';
import type { RosterRow } from '@/mock/school-admin';

import { AddRosterPersonSheet } from './AddRosterPersonSheet';

const TITLE = 'Roster Manager';
const SEARCH = 'Search students, teachers, classes, or reports...';
const ACCEPT = '.csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const SAVE_FAILED = 'Couldn’t save the file. Please try again.';
const NO_PICKER = 'Upload a roster from Maple on the web: this app can’t open files yet.';

const save = (name: string, csv: string, done: string) =>
  saveCsv(name, csv)
    .then(() => toast(done))
    .catch(() => toast(SAVE_FAILED));
const CLAIM_CARDS = 'parent-claim-cards.html';
const BADGES = 'sign-in-badges.html';
/** Where Maple is served, so a card's QR code opens its claim page: this site on the web, the configured one on phones. */
const siteOrigin = () =>
  Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : (process.env.EXPO_PUBLIC_SITE_URL ?? '');
const saveSheet = (name: string, html: string, done: string) =>
  saveFile(name, new TextEncoder().encode(html).buffer as ArrayBuffer, 'text/html')
    .then((problem) => toast(problem ?? done))
    .catch(() => toast(SAVE_FAILED));
/** A row's details under the names the import's fields go by, for editing it. */
const rowFields = (x: RosterRow): Record<string, string> => ({
  'First Name': x.first,
  'Last Name': x.last,
  'Class / Grade': x.cls,
  'Date of Birth': x.dob,
  Gender: x.gender,
  'Parent Phone': x.phone,
  'Parent Email': x.email,
});
const say = (p: Promise<Outcome>) => void p.then((r) => toast(r.detail));
const sayIfRefused = (p: Promise<Outcome>) => void p.then((r) => (r.ok ? undefined : toast(r.detail)));

function SchoolRosters({ school }: { school: SchoolRef }) {
  const { wide } = useShell();
  const me = useMe();
  const unread = useUnreadCount();
  const page = useRosterPage(school.id);
  const act = useRosterActions(school.id);
  const learners = useSchoolLearners(school.id);
  const [adding, setAdding] = useState<string | null>(null);
  const [editing, setEditing] = useState<RosterRow | null>(null);
  const design = useMemo(() => (page.data ? rosterDesign(page.data, new Date()) : null), [page.data]);
  const person = me.data ? { ...adminMe(me.data, school.id, unread.data ?? 0), avatar: undefined } : { name: '', role: '', initial: '', notifications: 0 };

  const live = useMemo<RosterLive | null>(() => {
    if (!design || !page.data) return null;
    const data = page.data;
    const id = design.importId;
    // Claim codes are for the learners the open import added, or the latest finished one once it is done.
    const claimFrom = id ?? data.recent[0]?.id ?? null;
    const needsImport = () => toast('Upload a roster first.');
    return {
      audience: design.audience,
      hasImport: id !== null,
      upload: async (audience) => {
        if (!pickUpload) {
          toast(NO_PICKER);
          return false;
        }
        const file = await pickUpload(ACCEPT);
        if (!file) return false;
        const r = await act.upload(audienceKey(audience), file);
        toast(r.detail);
        return r.ok;
      },
      setMapping: (m) => (id === null ? needsImport() : sayIfRefused(act.setMapping(id, m))),
      resetMapping: () => (id === null ? needsImport() : say(act.resetMapping(id))),
      fixEmail: (n, email) => (id === null ? needsImport() : sayIfRefused(act.fixRow(id, n, { 'Parent Email': email }))),
      remove: (rows) => (id === null ? needsImport() : say(act.remove(id, rows))),
      importRows: (rows) => (id === null ? needsImport() : say(act.importRows(id, rows))),
      claimCodes: (send) => {
        if (claimFrom === null) return toast('Import learners first: claim codes are for learners already on Maple.');
        void act.claimCodes(claimFrom, send, []).then(({ outcome, codes }) => {
          if (!outcome.ok || send === 'sms') return toast(outcome.detail);
          const html = claimCardsHtml(codes, { school: school.name, origin: siteOrigin() });
          void saveSheet(CLAIM_CARDS, html, `${outcome.detail} Saved as ${CLAIM_CARDS}: open it to print the cards.`);
        });
      },
      downloadTemplate: (name) => {
        const t = data.templates.find((x) => x.name === name);
        if (t) void save(t.file, templateCsv(t), `${t.file} saved.`);
      },
      downloadTemplates: () => {
        for (const t of data.templates) void save(t.file, templateCsv(t), 'Student, teacher and parent templates saved (CSV).');
      },
      exportErrors: (rows) => {
        if (!rows.some((r) => r.status !== 'Ready')) return toast('No rows need fixing.');
        void save('roster-rows-to-fix.csv', errorsCsv(rows), 'Rows that need fixing saved (CSV).');
      },
      history: () => toast(importHistory(data.recent)),
      addIndividual: setAdding,
      editRow: (row) => (id === null ? needsImport() : setEditing(row)),
    };
  }, [design, page.data, act, school.name]);

  const editId = design?.importId ?? null;
  const sheet = (
    <>
      <AddRosterPersonSheet audience={adding} onClose={() => setAdding(null)} onAdd={(fields) => act.addRow(audienceKey(adding ?? 'Students'), fields)} />
      {editing && editId !== null ? (
        <AddRosterPersonSheet
          key={editing.n}
          audience={design?.audience ?? 'Students'}
          initial={rowFields(editing)}
          onClose={() => setEditing(null)}
          onAdd={(fixes) => act.fixRow(editId, editing.n, fixes)}
        />
      ) : null}
    </>
  );
  if (design && live) {
    const a = { me: person, roster: design.roster };
    const print = (badges: readonly NewBadge[]) =>
      void saveSheet(BADGES, badgeSheetHtml(badges, { school: school.name, origin: siteOrigin() }), `Saved as ${BADGES}: open it to print. It holds PINs, so delete it once the badges are given out.`);
    const card = <SchoolLearnersCard desk={learners} print={print} phone={!wide} />;
    // A new import starts the desk afresh (its audience and what is ticked); the phone keeps showing the file just
    // uploaded.
    return (
      <>
        {wide ? <RosterDesk key={design.importId ?? 0} a={a} live={live} learners={card} /> : <RosterPhone a={a} live={live} learners={card} />}
        {sheet}
      </>
    );
  }
  const body = page.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load the roster." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void page.refetch()} />
    </View>
  ) : (
    <Loading label="Loading the roster" />
  );
  return wide ? (
    <AdminDesk me={person} search={SEARCH} active="Rosters">
      <PageHead title={TITLE} subtitle="Import and manage students, teachers and parents with smart CSV tools." />
      {body}
    </AdminDesk>
  ) : (
    <AdminPhone me={person}>
      <PageHead title={TITLE} subtitle="Import and manage students, teachers and parents." phone />
      {body}
    </AdminPhone>
  );
}

/** Real builds: the Roster Manager for the school the person runs admissions at. */
export function LiveRosters() {
  const me = useMe();
  const school = me.data ? admissionsSchools(me.data.memberships)[0] : undefined;
  if (me.data && !school) {
    return (
      <Screen title={TITLE}>
        <EmptyState icon="people" title="For school leaders and registrars" body="Your school's leaders and registrar import its students, teachers and parents." />
      </Screen>
    );
  }
  return school ? <SchoolRosters key={school.id} school={school} /> : <Loading label="Loading your schools" />;
}

const styles = StyleSheet.create({
  state: { alignItems: 'flex-start', gap: 12, paddingVertical: 24 },
});
