import { Image } from '@/components/picture';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Modal } from '@/components/ui/Modal';
import { useWindowDimensions } from '@/lib/window-size';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Breakpoints } from '@/constants/theme';
import { useAuth } from '@/lib/auth/auth-context';
import { learnerContext, openLearnerContext } from '@/lib/learner-context';
import { mockApi, mockData } from '@/lib/mock';
import type { Portal } from '@/lib/navigation';
import { usePortal } from '@/lib/portal-context';
import { SwitcherContext } from '@/lib/switcher-context';
import { type LearnerWorkspaces, type Mode, modesFrom, startingMode, type TeacherWorkspaces } from '@/lib/switcher-modes';
import { openTeacherWorkspace, teacherWorkspace, workspaceToOpen } from '@/lib/teacher-workspace';

import { useLearnerWorkspaces, useTeacherWorkspaces } from './use-teacher-menu';
import { Maple } from '@/constants/maple';
import { Overlay } from '@/constants/palette';

interface Account {
  key?: 'student' | 'teacher' | 'parent' | 'institution' | 'admin';
  portal?: Portal;
  name: string;
  email?: string;
  role: string;
  photo: number;
  current: boolean;
}

const BLUE = Maple.blue;
const INK = Maple.navy;
/**
 * Design builds show the reference's modes and accounts; the real app lists the person's own
 * modes, in the design's cards when there is design data.
 */
function modesFor(portals: readonly Portal[], workspaces: TeacherWorkspaces | undefined, learning: LearnerWorkspaces | undefined): Mode[] {
  const designed = mockApi()?.shared.contexts;
  if (designed) return [...designed];
  return modesFrom(portals, mockData()?.shared.contexts, workspaces, learning);
}

function Tile({ m, phone }: { m: Mode; phone: boolean }) {
  const size = phone ? 52 : 70;
  if (m.tile) return <Image decorative source={m.tile} style={{ width: size, height: size, borderRadius: phone ? 12 : 16 }} />;
  return (
    <View style={[styles.tileBox, { width: size, height: size, backgroundColor: `${m.tint}1A` }]}>
      <Icon name={m.icon} size={phone ? 24 : 32} color={m.tint} />
    </View>
  );
}

function ModeCard({ m, on, phone, onPress }: { m: Mode; on: boolean; phone: boolean; onPress: () => void }) {
  const p = phone;
  return (
    <Pressable style={[styles.card, p && styles.cardP, on && styles.cardOn]} onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`${m.title}${m.tagline ? `, ${m.tagline}` : ''}`}>
      <Tile m={m} phone={p} />
      <View style={styles.flex}>
        <Text style={[styles.mTitle, p && styles.mTitleP]}>{m.title}</Text>
        {m.tagline ? <Text style={[styles.mTag, p && styles.mTagP]}>{m.tagline}</Text> : null}
        {m.detail ? <Text style={[styles.mBody, p && styles.mBodyP]}>{p ? m.short : m.detail}</Text> : null}
      </View>
      {m.photo ? <Image decorative source={m.photo} style={p ? styles.photoP : styles.photo} /> : null}
      {on ? (
        <View style={[styles.tick, p && styles.tickP]}>
          <Icon name="check" size={p ? 13 : 16} color={Maple.surface} />
        </View>
      ) : (
        <View style={styles.chev}>
          <Icon name="chevronRight" size={p ? 16 : 20} color={INK} />
        </View>
      )}
    </Pressable>
  );
}

function Accounts({
  list,
  activePortal,
  onSelect,
}: {
  list: readonly Account[];
  activePortal: Portal;
  onSelect: (a: Account) => void;
}) {
  return (
    <>
      <View style={styles.divider}>
        <View style={styles.line} />
        <Text style={styles.dividerText}>Your Dummy Test Accounts</Text>
        <View style={styles.line} />
      </View>
      <View style={styles.accounts}>
        {list.map((a, i) => {
          const isCurrent = a.portal ? a.portal === activePortal : a.current;
          return (
            <Pressable
              key={a.name}
              style={[styles.account, i > 0 && styles.accountRule]}
              onPress={() => onSelect(a)}
              accessibilityRole="button"
              accessibilityLabel={`Switch to ${a.name} (${a.role})`}>
              <Image decorative source={a.photo} style={styles.face} />
              <View style={styles.flex}>
                <Text style={styles.accName}>{a.name}</Text>
                <Text style={styles.accRole}>{a.role}</Text>
              </View>
              <Text style={isCurrent ? styles.current : styles.switchPill}>
                {isCurrent ? 'Current' : 'Switch'}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

/** The 1-tap role and school switcher: a sheet that slides up on phones and sits centred on wide screens (built to its reference). */
export function SwitcherProvider({ children }: { children: ReactNode }) {
  const { portal, portals, setPortal } = usePortal();
  const { signOut } = useAuth();
  const queryClient = useQueryClient();
  const learning = useLearnerWorkspaces(portals.includes('learner'));
  const modes = modesFor(portals, useTeacherWorkspaces(portals.includes('teacher')), learning);
  const accounts = mockApi()?.shared.accounts;
  const [visible, setVisible] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const wide = width >= Breakpoints.wide;
  const phone = !wide;
  // The chosen mode while its portal is still the one in use; otherwise the first mode for the portal.
  // Every page reloads its data for the newly chosen workspace (the person and their list of schools stay).
  const openWorkspace = (next: string) => void openTeacherWorkspace(queryClient, next);
  // A teacher starts in their first workspace (their first school, else their personal teaching), and starts
  // there again when the one chosen is not theirs, so the card the switcher marks is the work the pages show.
  const available = modes.flatMap((m) => (m.portal === 'teacher' && m.workspace !== undefined ? [m.workspace] : []));
  const toOpen = workspaceToOpen(teacherWorkspace(), available);
  useEffect(() => {
    if (toOpen !== null) openWorkspace(toOpen);
  });
  const workspace = toOpen ?? teacherWorkspace();
  // A learner with both kinds of work starts on their school's. Somebody with one kind has no choice to name.
  const studies = modes.some((m) => m.learning !== undefined);
  const learningNow = studies ? (learnerContext() ?? 'school') : null;
  const known = learning !== undefined || !portals.includes('learner');
  useEffect(() => {
    if (known && learningNow !== learnerContext()) void openLearnerContext(queryClient, learningNow);
  });
  const current =
    modes.find((m) => m.key === chosen && m.portal === portal) ??
    modes.find((m) => m.portal === portal && workspace !== null && m.workspace === workspace) ??
    modes.find((m) => m.portal === portal && m.learning !== undefined && m.learning === learningNow) ??
    startingMode(modes, portal) ??
    modes[0];

  const choose = (m: Mode) => {
    setChosen(m.key);
    // A teacher card opens its workspace; the teacher pages then load that school's (or personal) work.
    if (m.workspace !== undefined && m.workspace !== teacherWorkspace()) openWorkspace(m.workspace);
    if (m.learning !== undefined && m.learning !== learnerContext()) void openLearnerContext(queryClient, m.learning);
    setPortal(m.portal);
    setVisible(false);
    router.replace('/');
  };
  const chooseAccount = (a: Account) => {
    if (a.key) mockApi()?.shared.setActiveDemoAccount(a.key);
    if (a.portal) {
      setChosen(null);
      setPortal(a.portal);
    }
    setVisible(false);
    router.replace('/');
  };
  const value = { open: () => setVisible(true), label: current?.title ?? '' };

  return (
    <SwitcherContext.Provider value={value}>
      {children}
      <Modal visible={visible} transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={() => setVisible(false)}>
        <View style={[styles.backdrop, wide && styles.backdropWide]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setVisible(false)} accessibilityRole="button" accessibilityLabel="Close" />
          <View style={[styles.sheet, wide ? styles.sheetWide : [styles.sheetP, { paddingBottom: insets.bottom + 16 }]]} accessibilityViewIsModal>
            {phone ? <View style={styles.handle} /> : null}
            <View style={styles.head}>
              <View style={styles.flex}>
                <Text style={[styles.title, phone && styles.titleP]} accessibilityRole="header">
                  Switch Your Role & School
                </Text>
                <Text style={[styles.sub, phone && styles.subP]}>Choose how you want to use Maple. You can switch anytime.</Text>
              </View>
              <Pressable onPress={() => setVisible(false)} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} style={styles.close}>
                <Text style={[styles.closeText, phone && styles.closeTextP]}>✕</Text>
              </Pressable>
            </View>
            <ScrollView style={styles.scroll} contentContainerStyle={[styles.list, phone && styles.listP]} showsVerticalScrollIndicator={false}>
              {modes.map((m) => (
                <ModeCard key={m.key} m={m} on={m.key === current?.key} phone={phone} onPress={() => choose(m)} />
              ))}
              {accounts ? <Accounts list={accounts} activePortal={portal} onSelect={chooseAccount} /> : null}
              <Pressable
                style={[styles.add, phone && styles.addP]}
                onPress={() => {
                  setVisible(false);
                  void signOut().then(() => router.replace('/sign-in'));
                }}
                accessibilityRole="button">
                <View style={styles.addIcon}>
                  <Icon name="plus" size={phone ? 13 : 15} color={BLUE} />
                </View>
                <Text style={[styles.addText, phone && styles.addTextP]}>Sign in with Another Account</Text>
              </Pressable>
              {/* The designed pages have no sign-out of their own, so the real app offers it here. */}
              <Pressable
                style={[styles.signOut, phone && styles.addP]}
                onPress={() => {
                  setVisible(false);
                  void signOut();
                }}
                accessibilityRole="button">
                <Icon name="logout" size={phone ? 13 : 15} color={INK} />
                <Text style={[styles.addText, phone && styles.addTextP]}>Sign out</Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SwitcherContext.Provider>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: Overlay.tint0B1424A40 },
  backdropWide: { justifyContent: 'center', alignItems: 'center', padding: 24 },
  sheet: { backgroundColor: Maple.surface },
  sheetWide: { width: 580, maxHeight: '96%', paddingHorizontal: 22, paddingTop: 20, paddingBottom: 20, borderRadius: 14 },
  sheetP: { maxHeight: '86%', paddingHorizontal: 12, paddingTop: 8, borderTopLeftRadius: 18, borderTopRightRadius: 18 },
  handle: { alignSelf: 'center', width: 32, height: 4, borderRadius: 2, marginBottom: 14, backgroundColor: Maple.faint },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 2 },
  title: { fontSize: 22, fontWeight: '700', color: INK, letterSpacing: -0.4 },
  titleP: { fontSize: 18 },
  sub: { marginTop: 6, fontSize: 14.5, color: Maple.body },
  subP: { marginTop: 8, fontSize: 12.5, lineHeight: 17 },
  close: { paddingTop: 4, paddingHorizontal: 4 },
  closeText: { fontSize: 20, color: INK },
  closeTextP: { fontSize: 16 },
  scroll: { flexGrow: 0 },
  list: { gap: 13, paddingTop: 22 },
  listP: { gap: 9, paddingTop: 18 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 18, minHeight: 107, paddingLeft: 18, paddingRight: 18, paddingVertical: 14, borderRadius: 12, borderWidth: 1, borderColor: Maple.disabledSurface, backgroundColor: Maple.surface },
  cardP: { gap: 12, minHeight: 82, paddingLeft: 10, paddingRight: 10, paddingVertical: 10 },
  cardOn: { borderWidth: 2, borderColor: Maple.blue, backgroundColor: Maple.blueSoft },
  tileBox: { borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  mTitle: { fontSize: 16, fontWeight: '700', color: INK },
  mTitleP: { fontSize: 12.5 },
  mTag: { marginTop: 2, fontSize: 14, color: Maple.body },
  mTagP: { fontSize: 11 },
  mBody: { marginTop: 8, fontSize: 12.5, lineHeight: 17, color: Maple.body },
  mBodyP: { marginTop: 5, fontSize: 9.5, lineHeight: 14 },
  photo: { width: 64, height: 64, borderRadius: 32 },
  photoP: { width: 44, height: 44, borderRadius: 22, alignSelf: 'flex-start', marginTop: 2 },
  tick: { width: 26, height: 26, borderRadius: 13, backgroundColor: BLUE, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start', marginTop: 8 },
  tickP: { width: 20, height: 20, borderRadius: 10, marginTop: 4 },
  chev: { width: 26, alignItems: 'center' },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 6 },
  line: { flex: 1, height: 1, backgroundColor: Maple.blueSelected },
  dividerText: { fontSize: 14.5, color: Maple.body },
  accounts: { borderRadius: 10, borderWidth: 1, borderColor: Maple.disabledSurface, paddingHorizontal: 16 },
  account: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10 },
  accountRule: { borderTopWidth: 1, borderTopColor: Maple.blueSelected },
  face: { width: 44, height: 44, borderRadius: 22 },
  accName: { fontSize: 15.5, fontWeight: '600', color: INK },
  accRole: { marginTop: 2, fontSize: 13.5, color: Maple.body },
  current: { paddingHorizontal: 13, paddingVertical: 5, borderRadius: 999, backgroundColor: Maple.blueSelected, fontSize: 13.5, fontWeight: '500', color: BLUE, overflow: 'hidden' },
  switchPill: { paddingHorizontal: 13, paddingVertical: 5, borderRadius: 999, backgroundColor: Maple.blueSoft, fontSize: 13.5, fontWeight: '600', color: Maple.body, overflow: 'hidden' },
  add: { height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, borderRadius: 10, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.blueSoft },
  addP: { height: 42, marginTop: 4, borderColor: Maple.blueSoft },
  signOut: { height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 10, borderWidth: 1, borderColor: Maple.blueSelected },
  addIcon: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: BLUE, alignItems: 'center', justifyContent: 'center' },
  addText: { fontSize: 15, fontWeight: '500', color: INK },
  addTextP: { fontSize: 12.5 },
});
