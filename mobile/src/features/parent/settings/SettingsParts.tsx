import { Image, type Picture } from '@/components/picture';
import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { useCurrentChild } from '@/features/portal/PortalFrame';
import { Avatar, Btn, Card, CardHead, Pill, Toggle } from '@/features/portal/PortalParts';
import type { GuardianItem, ParentSettingsData, PortalChild } from '@/features/portal/portalTypes';
import { BLUE, BODY, GREEN, LINE, NAVY, RED, SELECT, SOFT, WHITE } from '@/features/portal/tokens';
import type { IconName } from '@/lib/icons';
import { Maple } from '@/constants/maple';
import { Overlay } from '@/constants/palette';

import type { ApiParentPreferences, ParentSettingsLive } from './settings-data';

type Settings = ParentSettingsData;

const addChild = () => router.push('/claim-child');

/** My Children: each linked child with their school, and "Claim Another Child". */
export function ChildrenCard({ list, phone = false }: { list: readonly PortalChild[]; phone?: boolean }) {
  const [, setCurrent] = useCurrentChild();
  const openChild = (c: PortalChild) => {
    setCurrent(c.id);
    router.push('/family/academics');
  };
  const rows = (
    <View style={styles.childList}>
      {list.map((c) => (
        <Pressable
          key={c.id}
          style={({ hovered }) => [styles.child, phone && styles.childPhone, hovered && styles.hover]}
          onPress={() => openChild(c)}
          accessibilityRole="button"
          accessibilityLabel={`${c.name}, ${c.level}, ${c.school}`}>
          <Image decorative source={c.avatar} style={phone ? styles.childAvatarPhone : styles.childAvatar} contentFit="cover" />
          <View style={styles.flex}>
            <Text style={styles.childName}>{c.name}</Text>
            {phone ? (
              <>
                <Text style={styles.childMeta}>{c.level}</Text>
                <Text style={styles.childMeta}>{c.school}</Text>
              </>
            ) : (
              <Text style={styles.childMeta}>{`${c.level}   •   ${c.school}`}</Text>
            )}
          </View>
          {phone ? null : <Pill label="Active" tone="green" size={14} style={styles.active} />}
          <Icon name="chevronRight" size={22} color={BLUE} />
        </Pressable>
      ))}
      <Pressable style={[styles.claim, phone && styles.claimPhone]} onPress={addChild} accessibilityRole="button" accessibilityLabel="Claim Another Child">
        <View style={[styles.claimTile, phone && styles.claimTilePhone]}>
          <Icon name="qr" size={34} color={BLUE} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.claimTitle}>Claim Another Child</Text>
          <Text style={styles.claimBody}>
            {phone
              ? "Scan your child's school QR code or enter the join code to add them to your account."
              : "Scan your child's school QR code or enter the 6-digit join code provided by the school to add them to your account."}
          </Text>
        </View>
        <Icon name="chevronRight" size={22} color={BLUE} />
      </Pressable>
    </View>
  );
  if (phone) {
    return (
      <View style={styles.section}>
        <View style={styles.sectionHead}>
          <Text style={styles.phoneSection}>My Children</Text>
          <Btn label="Add Child" icon="plus" onPress={addChild} height={48} style={styles.addBtn} />
        </View>
        {rows}
      </View>
    );
  }
  return (
    <Card style={styles.gapCard}>
      <CardHead title="My Children" subtitle="Manage the children linked to your account." size={20} right={<Btn label="Add Child" icon="plus" onPress={addChild} height={50} style={styles.addBtn} />} />
      {rows}
    </Card>
  );
}

/** How to Add a Child: the three steps beside the reference's phone mock-up. */
export function HowToCard({ s }: { s: Settings }) {
  return (
    <Card style={styles.howCard}>
      <View style={styles.howSteps}>
        <Text style={styles.cardTitle}>How to Add a Child</Text>
        {s.howTo.map((h) => (
          <View key={h.title} style={styles.howStep}>
            <View style={styles.howIcon}>
              <Icon name={h.icon} size={26} color={BLUE} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.howTitle}>{h.title}</Text>
              <Text style={styles.howBody}>{h.body}</Text>
            </View>
          </View>
        ))}
      </View>
      <Image source={s.qrPhone} style={styles.qrPhone} contentFit="contain" accessibilityLabel="A phone scanning a school QR code" />
    </Card>
  );
}

/** Parent & Guardian Access: who else can see the children's updates, and how much. */
export function GuardiansCard({ s, phone = false, live }: { s: Settings; phone?: boolean; live?: ParentSettingsLive }) {
  const [localList, setLocalList] = useState<readonly GuardianItem[]>(s.guardians);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('Guardian');
  const [newContact, setNewContact] = useState('');
  const [newAccess, setNewAccess] = useState<'View Only' | 'Full Access'>('View Only');
  const [selected, setSelected] = useState<GuardianItem | null>(null);

  const guardians = live ? s.guardians : localList;
  const visible = phone ? guardians.slice(0, Math.max(2, guardians.length)) : guardians;

  const submitAdd = () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    if (live) {
      live.onAddGuardian({ name: trimmed, role: newRole.trim() || 'Guardian', contact: newContact.trim(), access: newAccess });
    } else {
      const fallbackAvatar = s.guardians[1]?.avatar ?? s.guardians[0]?.avatar;
      setLocalList((prev) => [...prev, { id: Date.now(), name: trimmed, role: newRole.trim() || 'Guardian', contact: newContact.trim(), access: newAccess, you: false, avatar: fallbackAvatar }]);
    }
    setNewName('');
    setNewRole('Guardian');
    setNewContact('');
    setNewAccess('View Only');
    setAdding(false);
  };

  const toggleAccess = (g: GuardianItem) => {
    const next: 'Full Access' | 'View Only' = g.access === 'Full Access' ? 'View Only' : 'Full Access';
    if (live && g.id) {
      live.onUpdateGuardian(g.id, { access: next });
    } else {
      setLocalList((prev) => prev.map((x) => (x.name === g.name ? { ...x, access: next } : x)));
    }
    setSelected(null);
  };

  const removeGuardian = (g: GuardianItem) => {
    if (live && g.id) {
      live.onDeleteGuardian(g.id);
    } else {
      setLocalList((prev) => prev.filter((x) => x.name !== g.name));
    }
    setSelected(null);
  };

  return (
    <Card style={[styles.gapCard, phone && styles.cardPhone]}>
      <CardHead
        title="Parent & Guardian Access"
        subtitle={phone ? 'Allow other trusted guardians to receive updates for your children.' : "Add family members who can receive updates and access your children's information."}
        size={phone ? 19 : 20}
        right={phone ? undefined : <Btn label="Add Guardian" icon="plus" kind="soft" onPress={() => setAdding(true)} height={50} style={styles.addBtn} />}
      />
      <View style={styles.childList}>
        {visible.map((g) => (
          <View key={g.id ? `g-${g.id}` : g.name} style={[styles.guardian, phone && styles.guardianPhone]}>
            <Avatar source={g.avatar} size={phone ? 48 : 64} badge={(g.verified ?? g.name.startsWith('John')) && !phone ? 'check' : 'none'} />
            <View style={styles.flex}>
              <Text style={[styles.guardianName, phone && styles.guardianNamePhone]} numberOfLines={1}>
                {g.name}
              </Text>
              <Text style={[styles.childMeta, phone && styles.guardianRolePhone]} numberOfLines={1}>
                {g.role}
              </Text>
            </View>
            <Pill label={g.access} tone={g.you ? 'green' : 'blue'} size={phone ? 13.5 : 14} style={phone ? styles.accessPhone : styles.access} />
            {g.you ? (
              phone ? (
                <View style={styles.dotsSpace} />
              ) : (
                <View style={styles.youChip}>
                  <Text style={styles.youText}>You</Text>
                </View>
              )
            ) : (
              <Pressable style={styles.dots} onPress={() => setSelected(g)} accessibilityRole="button" accessibilityLabel={`Options for ${g.name}`} hitSlop={8}>
                <Icon name="more" size={22} color={BLUE} />
              </Pressable>
            )}
          </View>
        ))}
      </View>
      {phone ? <Btn label="Add Guardian" icon="plus" kind="soft" onPress={() => setAdding(true)} height={50} /> : null}

      <Modal visible={adding} transparent animationType="fade" onRequestClose={() => setAdding(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Add Trusted Guardian</Text>
            <Text style={styles.modalSub}>Invite a family member to follow updates for your linked children.</Text>
            <TextInput style={styles.input} placeholder="Full name (e.g. Sarah K.)" value={newName} onChangeText={setNewName} accessibilityLabel="Guardian name" />
            <TextInput style={styles.input} placeholder="Relationship (e.g. Guardian (Uncle))" value={newRole} onChangeText={setNewRole} accessibilityLabel="Guardian relationship" />
            <TextInput style={styles.input} placeholder="Phone or email" value={newContact} onChangeText={setNewContact} accessibilityLabel="Guardian contact" />
            <View style={styles.accessToggleRow}>
              {(['View Only', 'Full Access'] as const).map((lvl) => (
                <Pressable key={lvl} style={[styles.choiceChip, newAccess === lvl && styles.choiceChipOn]} onPress={() => setNewAccess(lvl)} accessibilityRole="radio" accessibilityState={{ selected: newAccess === lvl }}>
                  <Text style={[styles.choiceChipText, newAccess === lvl && styles.choiceChipTextOn]}>{lvl}</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.modalActions}>
              <Btn label="Cancel" kind="outline" onPress={() => setAdding(false)} height={44} style={styles.flex} />
              <Btn label="Save Guardian" onPress={submitAdd} height={44} style={styles.flex} disabled={!newName.trim()} />
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={selected !== null} transparent animationType="fade" onRequestClose={() => setSelected(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{selected?.name}</Text>
            <Text style={styles.modalSub}>{selected ? `${selected.role} • ${selected.access}` : ''}</Text>
            {selected ? (
              <View style={styles.modalStack}>
                <Btn label={selected.access === 'Full Access' ? 'Switch to View Only' : 'Grant Full Access'} kind="soft" onPress={() => toggleAccess(selected)} height={46} />
                <Pressable style={styles.dangerBtn} onPress={() => removeGuardian(selected)} accessibilityRole="button" accessibilityLabel={`Remove ${selected.name}`}>
                  <Text style={styles.dangerBtnText}>Remove Guardian</Text>
                </Pressable>
                <Btn label="Close" kind="outline" onPress={() => setSelected(null)} height={44} />
              </View>
            ) : null}
          </View>
        </View>
      </Modal>
    </Card>
  );
}

/** A row with an icon, a title and a line, and a switch on the right. */
function SwitchRow({
  icon,
  title,
  body,
  value,
  onChange,
  whatsapp,
}: {
  icon?: IconName;
  title: string;
  body: string;
  value: boolean;
  onChange: (v: boolean) => void;
  whatsapp?: Picture;
}) {
  return (
    <View style={styles.switchRow}>
      {whatsapp ? <Image decorative source={whatsapp} style={styles.whatsapp} contentFit="contain" /> : icon ? <Icon name={icon} size={28} color={BLUE} /> : null}
      <View style={styles.flex}>
        <Text style={styles.switchTitle}>{title}</Text>
        <Text style={styles.switchBody}>{body}</Text>
      </View>
      <Toggle value={value} onChange={onChange} label={title} />
    </View>
  );
}

/** Privacy & permissions: three switches and the privacy policy. */
export function PrivacyCard({ s, live }: { s: Settings; live?: ParentSettingsLive }) {
  const [on, setOn] = useState<Readonly<Record<string, boolean>>>({ photos: true, names: true, contact: true });

  const valueFor = (key: string): boolean => {
    if (!live) return on[key] ?? false;
    if (key === 'photos') return live.preferences.photos;
    if (key === 'names') return live.preferences.names;
    if (key === 'contact') return live.preferences.contact;
    return false;
  };

  const toggle = (key: string, v: boolean) => {
    if (live) {
      const next: ApiParentPreferences = { ...live.preferences, [key]: v };
      live.onSavePreferences(next);
    } else {
      setOn((prev) => ({ ...prev, [key]: v }));
    }
  };

  return (
    <Card style={styles.gapCard}>
      <CardHead title="Privacy & permissions" subtitle="Control what information can be shared and how your child's data is used." size={20} />
      <View style={styles.boxList}>
        {s.privacy.map((p, i) => (
          <View key={p.key} style={i > 0 ? styles.boxLine : undefined}>
            <SwitchRow icon={p.icon} title={p.title} body={p.body} value={valueFor(p.key)} onChange={(v) => toggle(p.key, v)} />
          </View>
        ))}
      </View>
      <Btn label="View Full Privacy Policy" icon="doc" kind="outline" onPress={() => router.push('/privacy')} height={50} />
    </Card>
  );
}

/** Notifications: the Sunday WhatsApp digest and its number, then the other alerts. */
export function NotificationsCard({ s, phone = false, live }: { s: Settings; phone?: boolean; live?: ParentSettingsLive }) {
  const d = s.digest;
  const [on, setOn] = useState<Readonly<Record<string, boolean>>>({ digest: true, announcements: true, reminders: true, grades: true, messages: true });
  const [editingPhone, setEditingPhone] = useState(false);
  const [phoneDraft, setPhoneDraft] = useState(d.phone);
  const displayPhone = live ? live.preferences.whatsapp_phone || d.phone : phoneDraft || d.phone;

  const valueFor = (key: string): boolean => {
    if (!live) return on[key] ?? false;
    if (key === 'digest') return live.preferences.digest;
    if (key === 'announcements') return live.preferences.announcements;
    if (key === 'reminders') return live.preferences.reminders;
    if (key === 'grades') return live.preferences.grades;
    if (key === 'messages') return live.preferences.messages;
    return false;
  };

  const set = (key: string) => (v: boolean) => {
    if (live) {
      live.onSavePreferences({ ...live.preferences, [key]: v });
    } else {
      setOn((prev) => ({ ...prev, [key]: v }));
    }
  };

  const savePhone = () => {
    const cleaned = phoneDraft.trim();
    if (live) {
      live.onSavePreferences({ ...live.preferences, whatsapp_phone: cleaned });
    }
    setEditingPhone(false);
  };

  const digestOn = valueFor('digest');

  return (
    <Card style={styles.gapCard}>
      <CardHead title="Notifications" subtitle="Choose how and when you receive updates." size={20} />
      <View style={styles.digest}>
        <SwitchRow whatsapp={d.whatsapp} title={d.title} body={d.body} value={digestOn} onChange={set('digest')} />
        {digestOn ? (
          <View style={[styles.digestPhone, phone && styles.digestPhoneNarrow]}>
            <Text style={styles.digestLabel}>WhatsApp phone number</Text>
            <View style={styles.phoneRow}>
              <View style={styles.flagBox}>
                <Image decorative source={d.flag} style={styles.flag} contentFit="cover" />
              </View>
              {editingPhone ? (
                <TextInput
                  style={[styles.phoneField, styles.phoneInput]}
                  value={phoneDraft}
                  onChangeText={setPhoneDraft}
                  placeholder="+256 772 345 678"
                  accessibilityLabel="WhatsApp phone number"
                />
              ) : (
                <View style={styles.phoneField}>
                  <Text style={styles.phoneText} numberOfLines={1}>
                    {displayPhone}
                  </Text>
                </View>
              )}
              {editingPhone ? (
                <Btn label="Save" onPress={savePhone} height={50} style={styles.editBtn} />
              ) : (
                <Btn
                  label="Edit"
                  kind="outline"
                  onPress={() => {
                    setPhoneDraft(displayPhone);
                    setEditingPhone(true);
                  }}
                  height={50}
                  style={styles.editBtn}
                />
              )}
            </View>
            <View style={styles.note}>
              <Icon name="check" size={20} color={GREEN} />
              <Text style={styles.noteText}>{d.note}</Text>
            </View>
          </View>
        ) : null}
      </View>
      <View style={styles.boxList}>
        {s.alerts.map((a, i) => (
          <View key={a.key} style={i > 0 ? styles.boxLine : undefined}>
            <SwitchRow icon={a.icon} title={a.title} body={a.body} value={valueFor(a.key)} onChange={set(a.key)} />
          </View>
        ))}
      </View>
    </Card>
  );
}

/** Account Settings: name, email, phone and password, each opening its own edit. */
export function AccountCard({ s, phone = false, live }: { s: Settings; phone?: boolean; live?: ParentSettingsLive }) {
  const [editing, setEditing] = useState<{ label: string; value: string } | null>(null);
  const [draft, setDraft] = useState('');

  const openRow = (row: { label: string; value: string }) => {
    if (row.label === 'Change Password') {
      router.push('/forgot-password' as never);
      return;
    }
    if (row.label === 'Email') {
      setEditing(row);
      setDraft(row.value);
      return;
    }
    setEditing(row);
    setDraft(row.value);
  };

  const saveEdit = () => {
    if (!editing) return;
    const trimmed = draft.trim();
    if (live && trimmed) {
      if (editing.label === 'Name') live.onUpdateAccount({ name: trimmed });
      else if (editing.label === 'Phone Number') live.onUpdateAccount({ phone: trimmed });
    }
    setEditing(null);
  };

  return (
    <Card style={styles.gapCard}>
      <CardHead title="Account Settings" subtitle="Manage your personal account." size={20} />
      <View style={styles.boxList}>
        {s.account.map((a, i) => (
          <Pressable
            key={a.label}
            style={({ hovered }) => [styles.accountRow, i > 0 && styles.boxLine, hovered && styles.hover]}
            onPress={() => openRow(a)}
            accessibilityRole="button"
            accessibilityLabel={a.value ? `${a.label}: ${a.value}` : a.label}>
            <Icon name={a.icon} size={22} color={BLUE} />
            <View style={[styles.flex, !phone && styles.accountInline]}>
              <Text style={[styles.accountLabel, !phone && styles.accountLabelWide]}>{a.label}</Text>
              {a.value ? (
                <Text style={[styles.accountValue, phone && styles.accountValuePhone]} numberOfLines={1}>
                  {a.value}
                </Text>
              ) : null}
            </View>
            <Icon name="chevronRight" size={20} color={BLUE} />
          </Pressable>
        ))}
      </View>

      <Modal visible={editing !== null} transparent animationType="fade" onRequestClose={() => setEditing(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{editing?.label === 'Email' ? 'Account Email' : `Edit ${editing?.label ?? ''}`}</Text>
            {editing?.label === 'Email' ? (
              <Text style={styles.modalSub}>{`Your sign-in email is ${editing.value}. Contact Maple Support if you need to change it.`}</Text>
            ) : (
              <TextInput style={styles.input} value={draft} onChangeText={setDraft} accessibilityLabel={editing?.label ?? 'Value'} />
            )}
            <View style={styles.modalActions}>
              <Btn label={editing?.label === 'Email' ? 'Close' : 'Cancel'} kind="outline" onPress={() => setEditing(null)} height={44} style={styles.flex} />
              {editing?.label !== 'Email' ? <Btn label="Save" onPress={saveEdit} height={44} style={styles.flex} disabled={!draft.trim()} /> : null}
            </View>
          </View>
        </View>
      </Modal>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  hover: { backgroundColor: SOFT },
  gapCard: { gap: 18 },
  cardPhone: { padding: 16, gap: 14 },
  section: { gap: 14 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  phoneSection: { fontSize: 21, fontWeight: '800', color: NAVY },
  cardTitle: { fontSize: 20, fontWeight: '800', color: NAVY, letterSpacing: -0.2 },
  addBtn: { paddingHorizontal: 22 },
  childList: { gap: 12 },
  child: { flexDirection: 'row', alignItems: 'center', gap: 22, paddingHorizontal: 18, paddingVertical: 14, borderRadius: 14, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  childPhone: { gap: 18, paddingHorizontal: 14, paddingVertical: 12 },
  childAvatar: { width: 84, height: 84, borderRadius: 42 },
  childAvatarPhone: { width: 84, height: 84, borderRadius: 42 },
  childName: { fontSize: 20, fontWeight: '800', color: NAVY },
  childMeta: { marginTop: 3, fontSize: 15.5, color: BODY },
  active: { alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 8 },
  claim: { flexDirection: 'row', alignItems: 'center', gap: 22, padding: 18, borderRadius: 14, backgroundColor: Maple.blueSelected },
  claimPhone: { gap: 14, padding: 14 },
  claimTile: { width: 74, height: 74, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: WHITE, borderWidth: 1, borderColor: Maple.blueLine },
  claimTilePhone: { width: 64, height: 64 },
  claimTitle: { fontSize: 17, fontWeight: '700', color: BLUE },
  claimBody: { marginTop: 4, fontSize: 14.5, lineHeight: 21, color: BODY },
  howCard: { flexDirection: 'row', gap: 16, paddingBottom: 0, overflow: 'hidden' },
  howSteps: { flex: 1, gap: 22, paddingBottom: 20 },
  howStep: { flexDirection: 'row', alignItems: 'flex-start', gap: 18 },
  howIcon: { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center', backgroundColor: SELECT },
  howTitle: { fontSize: 16.5, fontWeight: '700', color: NAVY },
  howBody: { marginTop: 4, fontSize: 14.5, lineHeight: 21, color: BODY },
  qrPhone: { width: 196, height: 300, alignSelf: 'flex-end' },
  guardian: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 4 },
  guardianName: { fontSize: 16.5, fontWeight: '700', color: NAVY },
  guardianPhone: { gap: 12 },
  guardianNamePhone: { fontSize: 15 },
  guardianRolePhone: { fontSize: 13.5 },
  access: { alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 7 },
  accessPhone: { alignSelf: 'center', paddingHorizontal: 10, paddingVertical: 6 },
  youChip: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 8, backgroundColor: SOFT, borderWidth: 1, borderColor: LINE },
  youText: { fontSize: 14, fontWeight: '600', color: BODY },
  dots: { width: 32, alignItems: 'center', justifyContent: 'center' },
  dotsSpace: { width: 32 },
  boxList: { borderRadius: 14, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE, overflow: 'hidden' },
  boxLine: { borderTopWidth: 1, borderColor: LINE },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 18, paddingVertical: 16 },
  whatsapp: { width: 42, height: 42 },
  switchTitle: { fontSize: 16, fontWeight: '700', color: NAVY },
  switchBody: { marginTop: 3, fontSize: 14, lineHeight: 20, color: BODY },
  digest: { borderRadius: 14, borderWidth: 1, borderColor: LINE, backgroundColor: SOFT, overflow: 'hidden' },
  digestPhone: { paddingHorizontal: 18, paddingBottom: 18, gap: 10 },
  digestPhoneNarrow: { paddingHorizontal: 14 },
  digestLabel: { fontSize: 14, fontWeight: '600', color: NAVY },
  phoneRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  flagBox: { width: 52, height: 50, borderRadius: 12, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  flag: { width: 32, height: 22, borderRadius: 3 },
  phoneField: { flex: 1, height: 50, borderRadius: 12, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE, justifyContent: 'center', paddingHorizontal: 14 },
  phoneInput: { fontSize: 15.5, fontWeight: '600', color: NAVY },
  phoneText: { fontSize: 15.5, fontWeight: '600', color: NAVY },
  editBtn: { paddingHorizontal: 22 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  noteText: { flex: 1, fontSize: 13.5, color: BODY },
  accountRow: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 18, paddingVertical: 16 },
  accountInline: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  accountLabel: { fontSize: 15.5, fontWeight: '600', color: NAVY },
  accountLabelWide: { width: 145 },
  accountValue: { flex: 1, fontSize: 15, color: BODY },
  accountValuePhone: { marginTop: 2, fontSize: 14 },
  modalBackdrop: { flex: 1, backgroundColor: Overlay.blackA45, alignItems: 'center', justifyContent: 'center', padding: 20 },
  modalCard: { width: '100%', maxWidth: 440, borderRadius: 16, backgroundColor: WHITE, padding: 22, gap: 14, borderWidth: 1, borderColor: LINE },
  modalTitle: { fontSize: 19, fontWeight: '800', color: NAVY },
  modalSub: { fontSize: 14.5, lineHeight: 21, color: BODY },
  input: { height: 46, borderRadius: 10, borderWidth: 1, borderColor: LINE, paddingHorizontal: 14, fontSize: 15, color: NAVY, backgroundColor: WHITE },
  accessToggleRow: { flexDirection: 'row', gap: 10 },
  choiceChip: { flex: 1, height: 42, borderRadius: 10, borderWidth: 1, borderColor: LINE, alignItems: 'center', justifyContent: 'center', backgroundColor: SOFT },
  choiceChipOn: { borderColor: BLUE, backgroundColor: SELECT },
  choiceChipText: { fontSize: 14, fontWeight: '600', color: BODY },
  choiceChipTextOn: { color: BLUE },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  modalStack: { gap: 10 },
  dangerBtn: { height: 46, borderRadius: 10, borderWidth: 1, borderColor: RED, alignItems: 'center', justifyContent: 'center', backgroundColor: WHITE },
  dangerBtnText: { fontSize: 15, fontWeight: '700', color: RED },
});
