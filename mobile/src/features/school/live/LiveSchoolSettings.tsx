/**
 * School admin › Settings in real builds: the design's own page (SettingsDesk on a desk, SettingsPhone on a phone, each
 * in the school-admin frame) on the school's settings from the Go API. The people are the school's staff with their
 * positions; each position's switches are the school's own, inside Maple's policy, with a note on any that can't change;
 * the activity log is filtered by the API; the plan card is the school's Maple plan; and Add User, Import, the row
 * menu, the exports and System Settings all send to the API. While the page loads, or when it doesn't, the frame stays
 * and says so.
 */
import { type Href, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { type Admin, SettingsDesk, type SettingsLive, SettingsPhone } from '@/features/school/admin/SettingsViews';
import { AdminDesk, AdminPhone, PageHead } from '@/features/school/kit/AdminKit';
import { useSchoolProfile } from '@/features/school/profile/profile-api';
import { type LogFilter, useSchoolActivity, useSchoolSettings, useSettingsActions } from '@/features/school/settings/settings-api';
import {
  ACTIVITY_KINDS,
  logFromApi,
  monthRanges,
  offsetOf,
  peopleFromApi,
  permissionsFor,
  planFromApi,
  recentFromLog,
  roleTones,
  SETTINGS_MENU,
  SETTINGS_TABS,
  type SettingsUser,
  systemRows,
} from '@/features/school/settings/settings-data';
import { ExportSheet, InviteSheet, PersonSheet, SystemSheet } from '@/features/school/settings/SettingsSheets';
import { useSchoolSubscription } from '@/features/school/subscription/subscription-api';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { useUnreadCount } from '@/lib/inbox/queries';
import { leaderSchools, type SchoolRef } from '@/lib/roles';
import { adminMe } from '@/lib/school/admin-me';
import { toast } from '@/lib/toast';

const TITLE = 'Settings';
const SEARCH = 'Search users, roles, settings or help...';
const ALL_ACTS = 'All Activities';
const ALL_USERS = 'All Users';
const ALL_DATES = 'All Dates';
const NO_PLAN = { name: 'No Maple plan yet', until: 'Talk to Maple to choose a school plan', price: '', students: 0, limit: 1, features: [], next: '—', amount: '—', method: '—' };
const ROUTES: Readonly<Record<string, string>> = { 'Subscription & Billing': '/admin/subscription', 'School Profile': '/admin/school-profile', 'Academic Settings': '/admin/academics' };

type Open = { kind: 'invite'; many: boolean } | { kind: 'person'; user: SettingsUser } | { kind: 'export' } | { kind: 'system' } | null;

function Settings({ school }: { school: SchoolRef }) {
  const { wide } = useShell();
  const me = useMe();
  const unread = useUnreadCount();
  const page = useSchoolSettings(school.id);
  const sub = useSchoolSubscription(school.id);
  const profile = useSchoolProfile(school.id);
  const act = useSettingsActions(school.id);
  const [now] = useState(() => new Date());
  const [actF, setAct] = useState(ALL_ACTS);
  const [whoF, setWho] = useState(ALL_USERS);
  const [rangeF, setRange] = useState(ALL_DATES);
  const [open, setOpen] = useState<Open>(null);
  // The people in the log, kept from the last answer so choosing one can filter the next.
  const [actors, setActors] = useState<readonly { id: number; name: string }[]>([]);
  const offset = page.data ? offsetOf(page.data.system) : 3;
  const ranges = useMemo(() => monthRanges(now, offset), [now, offset]);
  const filter = useMemo<LogFilter>(() => {
    const range = ranges.find((r) => r.label === rangeF);
    const kind = ACTIVITY_KINDS[actF] as LogFilter['kind'];
    return { kind, user: actors.find((a) => a.name === whoF)?.id, from: range?.from, to: range?.to };
  }, [actF, whoF, rangeF, ranges, actors]);
  const log = useSchoolActivity(school.id, filter);
  if (log.data && log.data.actors.length !== actors.length) setActors(log.data.actors);
  const person = me.data ? adminMe(me.data, school.id, unread.data ?? 0) : { name: '', role: '', initial: '', notifications: 0 };

  const p = page.data;
  const view = useMemo(() => {
    if (!p) return null;
    const names = Object.fromEntries(p.positions.map((x) => [x.name, x.key]));
    const labels = Object.fromEntries(p.permissions.map((x) => [x.label, x.key]));
    const rows = log.data ? logFromApi(log.data, offsetOf(p.system)) : [];
    const form = profile.data?.form;
    const settings: Admin['settings'] = {
      tabs: SETTINGS_TABS,
      users: peopleFromApi(p, API_URL, now),
      roles: p.positions.map((x) => x.name),
      activityUsers: actors.map((x) => x.name),
      permissionAreas: p.areas,
      permissions: permissionsFor(p, 'bursar').areas,
      plan: (sub.data ? planFromApi(sub.data) : null) ?? NO_PLAN,
      log: rows,
      phoneMenu: SETTINGS_MENU,
      activity: recentFromLog(rows, now, offsetOf(p.system)),
    };
    const live: SettingsLive = {
      defaultRole: p.positions.find((x) => x.key === 'bursar')?.name ?? p.positions[0]?.name ?? '',
      permissionsFor: (role) => permissionsFor(p, names[role] ?? role),
      setSwitch: (role, label, on) => {
        void act.setSwitch(names[role] ?? role, labels[label] ?? label, on).then((r) => toast(r.error ?? `${role}: “${label}” ${on ? 'allowed' : 'turned off'}. Logged in the activity log.`));
      },
      viewAs: (role) => {
        const all = Object.values(permissionsFor(p, names[role] ?? role).areas).flat();
        const on = all.filter(([, v]) => v).length;
        toast(`As the ${role}: ${on} of ${all.length} permissions are on. Maple refuses the rest and names the switch.`);
      },
      activeRoles: p.positions.filter((x) => x.people > 0).length,
      logFilters: {
        act: [actF, setAct, [ALL_ACTS, ...Object.keys(ACTIVITY_KINDS)]],
        who: [whoF, setWho, [ALL_USERS, ...actors.map((x) => x.name)]],
        range: [rangeF, setRange, [ALL_DATES, ...ranges.map((r) => r.label)]],
      },
      addUser: () => setOpen({ kind: 'invite', many: false }),
      importUsers: () => setOpen({ kind: 'invite', many: true }),
      more: () => setOpen({ kind: 'export' }),
      userMenu: (user) => setOpen({ kind: 'person', user }),
      profileRows: [
        ['School name', form?.name ?? '—'],
        ['Curriculum', form?.curricula.join(', ') || '—'],
        ['Address', [form?.address, form?.district].filter(Boolean).join(', ') || '—'],
      ],
      systemRows: systemRows(p.system),
      editRow: (tab) => (tab === 'System Settings' ? setOpen({ kind: 'system' }) : router.push(ROUTES['School Profile'] as Href)),
      updateBilling: () => router.push(ROUTES['Subscription & Billing'] as Href),
      menu: (title) => {
        const to = ROUTES[title];
        if (to) router.push(to as Href);
        else toast(`${title} are set up with Maple for now.`);
      },
    };
    return { settings, tones: roleTones(settings.users), live, positions: p.positions.filter((x) => !x.finance).map((x) => ({ key: x.key, name: x.name })), system: p.system };
  }, [p, log.data, sub.data, profile.data, now, actors, actF, whoF, rangeF, ranges, act]);

  if (view) {
    const Page = wide ? SettingsDesk : SettingsPhone;
    const close = () => setOpen(null);
    return (
      <>
        <Page a={{ me: person, ROLE_TONE: view.tones, settings: view.settings }} live={view.live} />
        <InviteSheet visible={open?.kind === 'invite'} many={open?.kind === 'invite' && open.many} positions={view.positions} act={act} onClose={close} />
        <PersonSheet key={open?.kind === 'person' ? open.user.email : 'none'} user={open?.kind === 'person' ? open.user : null} positions={view.positions} act={act} onClose={close} />
        <ExportSheet visible={open?.kind === 'export'} filter={filter} act={act} onClose={close} />
        {open?.kind === 'system' ? <SystemSheet visible system={view.system} act={act} onClose={close} /> : null}
      </>
    );
  }
  const body = page.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load your school’s settings." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void page.refetch()} />
    </View>
  ) : (
    <Loading label="Loading your school’s settings" />
  );
  return wide ? (
    <AdminDesk me={person} search={SEARCH} active={TITLE}>
      <PageHead title={TITLE} subtitle="Manage your school's users, roles, permissions, subscription and system settings." />
      {body}
    </AdminDesk>
  ) : (
    <AdminPhone me={person}>
      <PageHead title={TITLE} subtitle="Manage users, roles, subscription and activity logs." phone />
      {body}
    </AdminPhone>
  );
}

/** Real builds: Settings for the school the person leads. */
export function LiveSchoolSettings() {
  const me = useMe();
  const school = me.data ? leaderSchools(me.data.memberships)[0] : undefined;
  if (me.data && !school) {
    return (
      <Screen title={TITLE}>
        <EmptyState icon="settings" title="For school leaders" body="Your school's leaders manage its staff, permissions and activity log here." />
      </Screen>
    );
  }
  return school ? <Settings key={school.id} school={school} /> : <Loading label="Loading your schools" />;
}

const styles = StyleSheet.create({
  state: { alignItems: 'flex-start', gap: 12, paddingVertical: 24 },
});
