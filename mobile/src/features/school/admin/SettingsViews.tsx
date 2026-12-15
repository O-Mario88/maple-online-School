import { type Href, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Bar, Btn, Card, CardHead, IconTile, Pill, Toggle, UnderTabs } from '@/features/portal/PortalParts';
import { BLUE, BODY, LINE, NAVY, RED, SELECT, SOFT, WHITE } from '@/features/portal/tokens';
import { Maple } from '@/constants/maple';
import { Overlay, Palette } from '@/constants/palette';
import { toast } from '@/lib/toast';

import { AdminDesk, AdminPhone, Cell, type Column, DataTable, Face, ListCard, ListRow, MenuRow, MiniBtn, PageHead, Pager, Search, SelectBox, StatusCell, useChoice, useSelection } from '../kit/AdminKit';
import type { SchoolAuditRow, SchoolSettingsLive, SchoolSettingsPageData, SchoolSettingsSectionData, SchoolStaffRow } from './settings-data';

type Admin = SchoolSettingsPageData;
type S = SchoolSettingsSectionData;
type User = SchoolStaffRow;
type LogRow = SchoolAuditRow;

/** A user's photo, or a coloured initial when there is none. */
function UserFace({ u, size = 30 }: { u: User; size?: number }) {
  if (u.avatar) return <Face source={u.avatar} size={size} />;
  return (
    <View style={[styles.initial, { width: size, height: size, borderRadius: size / 2, backgroundColor: u.status === 'Pending' ? Palette.pink500 : BLUE }]}>
      <Text style={styles.initialText}>{u.n}</Text>
    </View>
  );
}

/** The plan, capacity, usage, invoices and billing live on Subscription & Billing. */
const openSubscription = () => router.push('/admin/subscription' as Href);

/** Where each of the phone's settings rows leads; a setting Maple can't change yet says so. */
function openPhoneSetting(title: string, setView: (v: string) => void) {
  if (title === 'Users & Roles' || title === 'Audit Log') setView(title);
  else if (title === 'Subscription & Billing') openSubscription();
  else if (title === 'School Profile') router.push('/admin/school-profile' as Href);
  else if (title === 'Academic Settings') router.push('/admin/academics' as Href);
  else toast(`${title} aren’t available yet.`);
}

/** Roles, permissions and the plan, kept as page state or backed by the live API. */
function useSettings(s: S, live?: SchoolSettingsLive) {
  const [localUsers, setLocalUsers] = useState<readonly User[]>(s.users);
  const [role, setRole] = useState(s.roles[0] ?? 'Bursar');
  const [area, setArea] = useState('Finance');
  const [localPerms, setLocalPerms] = useState<Readonly<Record<string, Readonly<Record<string, readonly (readonly [string, boolean])[]>>>>>({
    [s.roles[0] ?? 'Bursar']: s.permissions,
  });
  const [previewRole, setPreviewRole] = useState(false);

  const users = live ? s.users : localUsers;
  const current = live ? (s.permissionsByRole?.[role] ?? s.permissions) : (localPerms[role] ?? s.permissions);

  const toggle = (label: string, on: boolean) => {
    if (live) {
      live.onTogglePermission({ role, area, label, allowed: on });
      return;
    }
    setLocalPerms((prev) => ({
      ...prev,
      [role]: {
        ...(prev[role] ?? s.permissions),
        [area]: (prev[role] ?? s.permissions)[area].map(([l, v]) => (l === label ? [l, on] : [l, v])),
      },
    }));
  };

  const addUser = (input: { name: string; email: string; role: string }) => {
    if (live) {
      live.onAddUser(input);
      return;
    }
    const n = localUsers.length + 1;
    setLocalUsers((prev) => [...prev, { id: Date.now(), n, name: input.name, email: input.email, role: input.role, status: 'Pending', last: 'Invited today', avatar: null }]);
  };

  const updateUser = (u: User, patch: { role?: string; status?: string }) => {
    if (live && u.id) {
      live.onUpdateUser(u.id, patch);
      return;
    }
    setLocalUsers((prev) => prev.map((x) => (x.n === u.n ? { ...x, ...patch } : x)));
  };

  const deleteUser = (u: User) => {
    if (live && u.id) {
      live.onDeleteUser(u.id);
      return;
    }
    setLocalUsers((prev) => prev.filter((x) => x.n !== u.n));
  };

  return { users, addUser, updateUser, deleteUser, role, setRole, area, setArea, current, toggle, previewRole, setPreviewRole };
}

/** Permissions for the chosen role and area, as switches. */
function Permissions({ s, st }: { s: S; st: ReturnType<typeof useSettings> }) {
  const list = st.current[st.area] ?? [];
  const enabledCount = list.filter(([, on]) => on).length;
  return (
    <Card style={styles.block}>
      <CardHead title="Role Permissions" subtitle="Configure what each role can access and do within the system." />
      <View style={styles.permHead}>
        <Text style={styles.meta}>Select Role</Text>
        <SelectBox value={st.role} options={s.roles} onChange={st.setRole} style={styles.flex} />
        <MiniBtn label={st.previewRole ? 'Exit Preview' : 'View as Role'} icon="eye" onPress={() => st.setPreviewRole((v) => !v)} />
      </View>
      {st.previewRole ? (
        <View style={styles.previewBanner}>
          <Text style={styles.previewText}>{`Previewing ${st.role}: ${enabledCount} of ${list.length} permissions enabled in ${st.area}.`}</Text>
        </View>
      ) : null}
      <UnderTabs items={s.permissionAreas} active={st.area} onChange={st.setArea} size={13.5} spread />
      {list.map(([label, on]) => (
        <View key={label} style={styles.perm}>
          <Icon name="info" size={16} color={BODY} />
          <Text style={styles.permText}>{label}</Text>
          <Toggle value={on} onChange={(v) => st.toggle(label, v)} label={label} />
        </View>
      ))}
    </Card>
  );
}

/** Tenant Roles, Permissions, Subscription & Audit Log on the desktop reference. */
export function SettingsDesk({ a, live }: { a: Admin; live?: SchoolSettingsLive }) {
  const s = a.settings;
  const st = useSettings(s, live);
  const [tab, setTab] = useState(s.tabs[0]);
  const [query, setQuery] = useState('');
  const [roleF, setRoleF, roleFs] = useChoice(['All Roles', ...s.roles]);
  const [statusF, setStatusF, statusFs] = useChoice(['All Status', 'Active', 'Pending', 'Suspended']);
  const [act, setAct, acts] = useChoice(['All Activities', 'Records', 'Payments', 'Logins']);
  const [who, setWho, whos] = useChoice(['All Users', ...s.activityUsers]);
  const [range, setRange, ranges] = useChoice(['Oct 1, 2026 – Oct 31, 2026', 'Sep 1, 2026 – Sep 30, 2026']);
  const [page, setPage] = useState(1);
  const [sel, toggle] = useSelection();

  // Modals for real actions (Add Staff, Edit Staff, Bulk Actions, Edit Profile/Billing)
  const [addingUser, setAddingUser] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState(s.roles[3] ?? 'Teacher');
  const [menuUser, setMenuUser] = useState<User | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [editField, setEditField] = useState<{ key: string; label: string; value: string } | null>(null);
  const [fieldDraft, setFieldDraft] = useState('');

  const users = useMemo(() => {
    const q = query.trim().toLowerCase();
    return st.users.filter((u) => (roleF === 'All Roles' || u.role === roleF) && (statusF === 'All Status' || u.status === statusF) && (!q || `${u.name} ${u.email} ${u.role}`.toLowerCase().includes(q)));
  }, [st.users, query, roleF, statusF]);

  const filteredLog = useMemo(() => {
    return s.log.filter((x) => {
      if (who !== 'All Users' && x.user !== who) return false;
      if (act === 'Records' && !/record|student|staff|role|permission|setting/i.test(x.action)) return false;
      if (act === 'Payments' && !/payment|fee|invoice|billing/i.test(x.action)) return false;
      if (act === 'Logins' && !/login|sign|password/i.test(x.action)) return false;
      return true;
    });
  }, [s.log, act, who]);

  const uCols: readonly Column<User>[] = [
    { label: '#', width: 26, render: (u) => <Cell>{u.n}</Cell> },
    {
      label: 'Name',
      flex: 1.5,
      render: (u) => (
        <View style={styles.nameCell}>
          <UserFace u={u} />
          <Cell strong>{u.name}</Cell>
        </View>
      ),
    },
    { label: 'Email', flex: 1.6, render: (u) => <Cell lines={2}>{u.email}</Cell> },
    { label: 'Role', flex: 1.3, render: (u) => <StatusCell label={u.role} tone={a.ROLE_TONE[u.role] ?? 'blue'} /> },
    { label: 'Status', flex: 0.8, render: (u) => <StatusCell label={u.status} tone={u.status === 'Active' ? 'green' : u.status === 'Suspended' ? 'red' : 'orange'} /> },
    { label: 'Last Active', flex: 1.1, render: (u) => <Cell>{u.last}</Cell> },
  ];
  const lCols: readonly Column<LogRow>[] = [
    { label: '#', width: 24, render: (x) => <Cell>{x.n}</Cell> },
    { label: 'Date & Time', flex: 1.2, render: (x) => <Cell>{x.when}</Cell> },
    { label: 'User', flex: 0.8, render: (x) => <Cell strong>{x.user}</Cell> },
    { label: 'Action', flex: 1.4, render: (x) => <Cell lines={2}>{x.action}</Cell> },
    { label: 'Details', flex: 1.4, render: (x) => <Cell lines={2}>{x.detail}</Cell> },
    { label: 'IP Address', flex: 0.9, render: (x) => <Cell>{x.ip}</Cell> },
  ];

  const p = s.plan;
  const totalOffset = s.totalUsersOffset ?? 18;
  const pendingOffset = s.pendingOffset ?? 3;
  const stats = [
    { value: String(st.users.length + totalOffset), label: 'Total Users', sub: `${st.users.filter((u) => u.status === 'Pending').length + pendingOffset} pending invitations`, icon: 'people' as const, tone: 'blue' as const },
    { value: String(s.roles.length), label: 'Active Roles', sub: 'Customizable', icon: 'doc' as const, tone: 'green' as const },
  ];
  const showUsers = tab === 'Users & Roles';

  const prof = s.profile ?? {
    schoolName: 'Kampala Hill School',
    curriculumLabel: 'UNEB (Uganda National Curriculum)',
    address: 'Plot 12, Kampala Road, Kampala',
    timeZone: 'East Africa Time (UTC+3)',
    languages: 'English, Luganda',
    dataRetention: '7 years (Uganda Data Protection Act)',
    paymentMethod: p.method,
  };

  const openFieldEdit = (key: string, label: string, value: string) => {
    setEditField({ key, label, value });
    setFieldDraft(value);
  };

  const saveFieldEdit = () => {
    if (!editField || !fieldDraft.trim()) return;
    if (live) {
      live.onUpdateProfile({ [editField.key]: fieldDraft.trim() });
    }
    setEditField(null);
  };

  const submitAddUser = () => {
    if (!newName.trim() || !newEmail.trim()) return;
    st.addUser({ name: newName.trim(), email: newEmail.trim(), role: newRole });
    setNewName('');
    setNewEmail('');
    setAddingUser(false);
  };

  return (
    <AdminDesk me={a.me} search="Search users, roles, settings or help..." active="Settings">
      <PageHead title="Settings" subtitle="Manage your school's users, roles, permissions, subscription and system settings." />
      <Card style={styles.tabCard}>
        <UnderTabs items={s.tabs} active={tab} onChange={setTab} size={15} style={styles.tabs} />
      </Card>
      <View style={styles.statRow}>
        {stats.map((x) => (
          <View key={x.label} style={styles.stat}>
            <IconTile icon={x.icon} tone={x.tone} size={54} radius={12} />
            <View>
              <Text style={styles.statValue}>{x.value}</Text>
              <Text style={styles.statLabel}>{x.label}</Text>
              <Text style={styles.meta}>{x.sub}</Text>
            </View>
          </View>
        ))}
        <View style={styles.stat}>
          <IconTile icon="star" tone="orange" size={54} radius={12} />
          <View>
            <Text style={styles.statValue}>{p.name}</Text>
            <Pill label="Active" tone="green" icon="check" size={12} />
            <Text style={styles.meta}>{p.until}</Text>
          </View>
        </View>
        <View style={styles.stat}>
          <IconTile icon="people" tone="blue" size={54} radius={12} />
          <View style={styles.flex}>
            <Text style={styles.statValue}>{`${p.students} / ${money1k(p.limit)}`}</Text>
            <Text style={styles.statLabel}>Students</Text>
            <View style={styles.usage}>
              <Bar value={p.students / p.limit} color={Maple.successText} height={6} style={styles.flex} />
              <Text style={styles.meta}>{`${Math.round((p.students / p.limit) * 100)}% used`}</Text>
            </View>
          </View>
        </View>
      </View>
      <View style={styles.row}>
        <View style={styles.main}>
          {showUsers ? (
            <Card style={styles.block}>
              <CardHead
                title="Users & Roles"
                subtitle="Manage staff accounts and assign roles."
                right={
                  <View style={styles.tools}>
                    <Btn label="Add User" icon="plus" onPress={() => setAddingUser(true)} height={40} />
                    <MiniBtn label="Import" icon="download" onPress={() => router.push('/admin/rosters' as Href)} />
                    <MiniBtn label="" icon="more" onPress={() => setBulkOpen(true)} />
                  </View>
                }
              />
              <View style={styles.tools}>
                <Search placeholder="Search users by name, email or role..." value={query} onChange={setQuery} style={styles.flex} />
                <SelectBox value={roleF} options={roleFs} onChange={setRoleF} width={150} />
                <SelectBox value={statusF} options={statusFs} onChange={setStatusF} width={150} />
              </View>
              <DataTable columns={uCols} rows={users} rowKey={(u) => String(u.id ?? u.n)} check menu dense selected={sel} onToggle={toggle} onMenu={setMenuUser} />
              <Pager pages={3} page={page} onPage={setPage} label={`Showing 1–${users.length} of ${st.users.length + totalOffset} users`} />
            </Card>
          ) : null}
          {tab === 'Permissions' ? <Permissions s={s} st={st} /> : null}
          {tab === 'School Profile' || tab === 'System Settings' ? (
            <Card style={styles.block}>
              <CardHead title={tab} subtitle={tab === 'School Profile' ? 'Name, crest, contacts and branding.' : 'Time zone, languages, data retention and backups.'} />
              {(tab === 'School Profile'
                ? [
                    ['school_name', 'School name', prof.schoolName],
                    ['curriculum_label', 'Curriculum', prof.curriculumLabel],
                    ['address', 'Address', prof.address],
                  ]
                : [
                    ['time_zone', 'Time zone', prof.timeZone],
                    ['languages', 'Languages', prof.languages],
                    ['data_retention', 'Data retention', prof.dataRetention],
                  ]
              ).map(([fieldKey, label, val]) => (
                <ListRow key={fieldKey} title={label} body={val} onPress={() => openFieldEdit(fieldKey, label, val)} right={<Icon name="chevronRight" size={18} color={BLUE} />} />
              ))}
            </Card>
          ) : null}
        </View>
        <View style={styles.side}>
          <Card style={styles.block}>
            <CardHead title="Subscription & Billing" size={17} right={<MiniBtn label="Manage Plan" icon="settings" onPress={openSubscription} />} />
            <View style={styles.plan}>
              <IconTile icon="star" tone="orange" size={56} radius={12} />
              <View style={styles.flex}>
                <View style={styles.planName}>
                  <Text style={styles.statValue}>{p.name}</Text>
                  <Pill label="Active" tone="green" icon="check" size={12} />
                </View>
                <Text style={styles.meta}>{p.until}</Text>
                <Text style={styles.price}>{p.price}</Text>
              </View>
            </View>
            <MiniBtn label="Change Plan" onPress={openSubscription} style={styles.changePlan} />
            {p.features.map((f) => (
              <View key={f} style={styles.feature}>
                <Icon name="check" size={18} color={Maple.successText} />
                <Text style={styles.featureText}>{f}</Text>
              </View>
            ))}
          </Card>
          <Card style={styles.block}>
            <CardHead title="Billing Information" link="View All" onLink={openSubscription} />
            {[
              ['Next Billing Date', p.next],
              ['Amount', p.amount],
              ['Payment Method', prof.paymentMethod || p.method],
            ].map(([k, v]) => (
              <View key={k} style={styles.kv}>
                <Text style={styles.key}>{k}</Text>
                <Text style={styles.value}>{v}</Text>
              </View>
            ))}
            <MiniBtn label="Update" onPress={() => openFieldEdit('payment_method', 'Payment Method', prof.paymentMethod || p.method)} style={styles.update} />
          </Card>
        </View>
      </View>
      {showUsers || tab === 'Audit Log' || tab === 'Permissions' ? (
        <View style={styles.bottom}>
          {tab !== 'Permissions' ? (
            <View style={styles.permCol}>
              <Permissions s={s} st={st} />
            </View>
          ) : null}
          {tab !== 'Permissions' ? (
            <Card style={[styles.block, styles.flex]}>
              <CardHead title="Tenant Activity Log" link="View All" onLink={() => setTab('Audit Log')} />
              <View style={styles.tools}>
                <SelectBox value={act} options={acts} onChange={setAct} style={styles.flex} />
                <SelectBox value={who} options={whos} onChange={setWho} style={styles.flex} />
                <SelectBox value={range} options={ranges} onChange={setRange} width={226} />
              </View>
              <DataTable columns={lCols} rows={filteredLog} rowKey={(x) => String(x.id ?? x.n)} dense />
              <Text style={styles.meta}>{"Entries can't be edited or deleted. Each one is chained to the one before it."}</Text>
            </Card>
          ) : null}
        </View>
      ) : null}

      <Modal visible={addingUser} transparent animationType="fade" onRequestClose={() => setAddingUser(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Invite Staff Member</Text>
            <TextInput style={styles.input} placeholder="Full name" value={newName} onChangeText={setNewName} accessibilityLabel="Staff full name" />
            <TextInput style={styles.input} placeholder="Work email" value={newEmail} onChangeText={setNewEmail} autoCapitalize="none" accessibilityLabel="Staff email" />
            <SelectBox value={newRole} options={s.roles} onChange={setNewRole} />
            <View style={styles.modalActions}>
              <Btn label="Cancel" kind="outline" onPress={() => setAddingUser(false)} height={44} style={styles.flex} />
              <Btn label="Send Invite" onPress={submitAddUser} height={44} style={styles.flex} disabled={!newName.trim() || !newEmail.trim()} />
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={menuUser !== null} transparent animationType="fade" onRequestClose={() => setMenuUser(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{menuUser?.name}</Text>
            <Text style={styles.meta}>{menuUser ? `${menuUser.email} • ${menuUser.role} (${menuUser.status})` : ''}</Text>
            {menuUser ? (
              <View style={styles.modalStack}>
                <Btn
                  label={menuUser.status === 'Active' ? 'Suspend Account' : 'Activate Account'}
                  kind="soft"
                  onPress={() => {
                    st.updateUser(menuUser, { status: menuUser.status === 'Active' ? 'Suspended' : 'Active' });
                    setMenuUser(null);
                  }}
                  height={44}
                />
                <Btn
                  label="Promote to Deputy Head (DOS)"
                  kind="outline"
                  onPress={() => {
                    st.updateUser(menuUser, { role: 'Deputy Head (DOS)' });
                    setMenuUser(null);
                  }}
                  height={44}
                />
                <Pressable
                  style={styles.dangerBtn}
                  onPress={() => {
                    st.deleteUser(menuUser);
                    setMenuUser(null);
                  }}
                  accessibilityRole="button">
                  <Text style={styles.dangerBtnText}>Remove Staff Member</Text>
                </Pressable>
                <Btn label="Close" kind="outline" onPress={() => setMenuUser(null)} height={44} />
              </View>
            ) : null}
          </View>
        </View>
      </Modal>

      <Modal visible={bulkOpen} transparent animationType="fade" onRequestClose={() => setBulkOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Staff Directory Actions</Text>
            <Btn label="Bulk Import via Roster Manager" kind="soft" onPress={() => { setBulkOpen(false); router.push('/admin/rosters' as Href); }} height={44} />
            <Btn label="Review Role Permissions" kind="outline" onPress={() => { setBulkOpen(false); setTab('Permissions'); }} height={44} />
            <Btn label="View Tenant Audit Log" kind="outline" onPress={() => { setBulkOpen(false); setTab('Audit Log'); }} height={44} />
            <Btn label="Close" kind="outline" onPress={() => setBulkOpen(false)} height={44} />
          </View>
        </View>
      </Modal>

      <Modal visible={editField !== null} transparent animationType="fade" onRequestClose={() => setEditField(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{`Update ${editField?.label ?? ''}`}</Text>
            <TextInput style={styles.input} value={fieldDraft} onChangeText={setFieldDraft} accessibilityLabel={editField?.label ?? 'Setting value'} />
            <View style={styles.modalActions}>
              <Btn label="Cancel" kind="outline" onPress={() => setEditField(null)} height={44} style={styles.flex} />
              <Btn label="Save Changes" onPress={saveFieldEdit} height={44} style={styles.flex} disabled={!fieldDraft.trim()} />
            </View>
          </View>
        </View>
      </Modal>
    </AdminDesk>
  );
}

function money1k(n: number): string {
  return n.toLocaleString('en-US');
}

/** The phone reference: the settings sections, your plan and recent activity. */
export function SettingsPhone({ a, live }: { a: Admin; live?: SchoolSettingsLive }) {
  const s = a.settings;
  const st = useSettings(s, live);
  const [view, setView] = useState<string | null>(null);
  const [addingUser, setAddingUser] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const p = s.plan;

  if (view) {
    return (
      <AdminPhone me={a.me}>
        <PageHead title={view} subtitle={view === 'Users & Roles' ? 'Staff accounts and their roles.' : view === 'Audit Log' ? 'Every change, by who and when.' : 'Choose what this role can do.'} phone onBack={() => setView(null)} />
        {view === 'Users & Roles' ? (
          <>
            {st.users.map((u) => (
              <View key={u.id ?? u.n} style={styles.userCard}>
                <UserFace u={u} size={42} />
                <View style={styles.flex}>
                  <Text style={styles.userName}>{u.name}</Text>
                  <Text style={styles.meta} numberOfLines={1}>
                    {u.email}
                  </Text>
                  <View style={styles.userPills}>
                    <StatusCell label={u.role} tone={a.ROLE_TONE[u.role] ?? 'blue'} />
                    <StatusCell label={u.status} tone={u.status === 'Active' ? 'green' : 'orange'} />
                  </View>
                </View>
              </View>
            ))}
            <Btn label="Add User" icon="plus" onPress={() => setAddingUser(true)} height={52} />
          </>
        ) : null}
        {view === 'Role Permissions' ? <Permissions s={s} st={st} /> : null}
        {view === 'Audit Log'
          ? s.log.map((x) => (
              <View key={x.id ?? x.n} style={styles.userCard}>
                <IconTile icon="doc" tone="purple" size={40} radius={10} />
                <View style={styles.flex}>
                  <Text style={styles.userName}>{x.action}</Text>
                  <Text style={styles.meta}>{`${x.user}  •  ${x.detail}`}</Text>
                  <Text style={styles.meta}>{`${x.when}  •  ${x.ip}`}</Text>
                </View>
              </View>
            ))
          : null}

        <Modal visible={addingUser} transparent animationType="fade" onRequestClose={() => setAddingUser(false)}>
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>Invite Staff Member</Text>
              <TextInput style={styles.input} placeholder="Full name" value={newName} onChangeText={setNewName} accessibilityLabel="Staff full name" />
              <TextInput style={styles.input} placeholder="Work email" value={newEmail} onChangeText={setNewEmail} autoCapitalize="none" accessibilityLabel="Staff email" />
              <View style={styles.modalActions}>
                <Btn label="Cancel" kind="outline" onPress={() => setAddingUser(false)} height={44} style={styles.flex} />
                <Btn
                  label="Send Invite"
                  onPress={() => {
                    if (newName.trim() && newEmail.trim()) {
                      st.addUser({ name: newName.trim(), email: newEmail.trim(), role: 'Teacher' });
                      setNewName('');
                      setNewEmail('');
                      setAddingUser(false);
                    }
                  }}
                  height={44}
                  style={styles.flex}
                  disabled={!newName.trim() || !newEmail.trim()}
                />
              </View>
            </View>
          </View>
        </Modal>
      </AdminPhone>
    );
  }
  return (
    <AdminPhone me={a.me}>
      <PageHead title="Settings" subtitle="Manage users, roles, subscription and activity logs." phone />
      {s.phoneMenu.map((m) => (
        <MenuRow
          key={m.title}
          icon={m.icon}
          tone={m.tone}
          title={m.title}
          body={m.body}
          onPress={() => openPhoneSetting(m.title, setView)}
        />
      ))}
      <ListCard title="Your Plan" right={<Pressable onPress={openSubscription} accessibilityRole="button" accessibilityLabel="Manage plan"><Text style={styles.link}>Manage</Text></Pressable>}>
        <View style={styles.phonePlan}>
          <IconTile icon="columns" tone="blue" size={40} radius={10} />
          <View style={styles.flex}>
            <View style={styles.planName}>
              <Text style={styles.userName}>{p.name}</Text>
              <Pill label="Active" tone="green" icon="check" size={12} />
            </View>
            <Text style={styles.meta}>{p.until}</Text>
          </View>
        </View>
        <View style={styles.usage}>
          <Bar value={p.students / p.limit} color={Maple.successText} height={8} style={styles.flex} />
          <Text style={styles.meta}>{`${Math.round((p.students / p.limit) * 100)}% used`}</Text>
        </View>
        <Text style={styles.meta}>{`${p.students} of ${money1k(p.limit)} students`}</Text>
      </ListCard>
      <ListCard title="Recent Activity" onAll={() => setView('Audit Log')}>
        {s.activity.map((x, i) => (
          <ListRow key={x.title} last={i === s.activity.length - 1} lead={<IconTile icon={x.icon} tone={x.tone} size={40} radius={10} />} title={x.title} body={x.when} />
        ))}
      </ListCard>
    </AdminPhone>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  meta: { marginTop: 2, fontSize: 12.5, color: BODY },
  link: { fontSize: 15, fontWeight: '600', color: BLUE },
  tabCard: { paddingVertical: 0, paddingHorizontal: 14 },
  tabs: { borderBottomWidth: 0 },
  statRow: { flexDirection: 'row', gap: 14, marginTop: 16 },
  stat: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 14, backgroundColor: WHITE, borderWidth: 1, borderColor: LINE },
  statValue: { fontSize: 20, fontWeight: '800', color: NAVY },
  statLabel: { marginTop: 2, fontSize: 14, color: NAVY },
  usage: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 16, marginTop: 16 },
  main: { flex: 1, minWidth: 0, gap: 16 },
  side: { width: 350, gap: 16 },
  block: { gap: 12, padding: 16 },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  nameCell: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  initial: { alignItems: 'center', justifyContent: 'center' },
  initialText: { fontSize: 12, fontWeight: '700', color: WHITE },
  bottom: { flexDirection: 'row', alignItems: 'flex-start', gap: 16, marginTop: 16 },
  permCol: { width: 520 },
  permHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  previewBanner: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: SELECT, borderWidth: 1, borderColor: Maple.blueLine },
  previewText: { fontSize: 13, fontWeight: '600', color: BLUE },
  perm: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  permText: { flex: 1, fontSize: 13.5, color: NAVY },
  plan: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  planName: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  price: { marginTop: 4, fontSize: 15, fontWeight: '700', color: NAVY },
  feature: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  featureText: { flex: 1, fontSize: 13.5, color: NAVY },
  kv: { flexDirection: 'row', paddingVertical: 8, borderBottomWidth: 1, borderColor: LINE },
  key: { width: 124, fontSize: 13.5, color: BODY },
  value: { flex: 1, fontSize: 13.5, color: NAVY },
  update: { alignSelf: 'flex-end' },
  changePlan: { alignSelf: 'flex-start', marginTop: -4, marginLeft: 68 },
  userCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  userName: { fontSize: 15.5, fontWeight: '700', color: NAVY },
  userPills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  phonePlan: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  modalBackdrop: { flex: 1, backgroundColor: Overlay.blackA45, alignItems: 'center', justifyContent: 'center', padding: 20 },
  modalCard: { width: '100%', maxWidth: 420, borderRadius: 16, backgroundColor: WHITE, padding: 20, gap: 12, borderWidth: 1, borderColor: LINE },
  modalTitle: { fontSize: 18, fontWeight: '800', color: NAVY },
  input: { height: 46, borderRadius: 10, borderWidth: 1, borderColor: LINE, paddingHorizontal: 14, fontSize: 15, color: NAVY, backgroundColor: SOFT },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  modalStack: { gap: 10 },
  dangerBtn: { height: 44, borderRadius: 10, borderWidth: 1, borderColor: RED, alignItems: 'center', justifyContent: 'center', backgroundColor: WHITE },
  dangerBtnText: { fontSize: 14.5, fontWeight: '700', color: RED },
});
