import type { Picture } from '@/components/picture';
import { router } from 'expo-router';
import { pageContentWidth } from '@/lib/layout';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { TypingScroll } from '@/components/shell/PageScroll';
import { useContentWidth, useShell } from '@/components/ui';
import { RefScale } from '@/features/public/home/RefScale';

import { CardHead, GoalCard, Hero, Leaderboard, Members, Resources, Sessions, Settings, StreakCard, Tabs, Tasks } from './SquadCards';
import { MainDiscussion } from './MainDiscussion';
import { LeaveSquad } from './LeaveSquad';
import { SquadChat } from './SquadChat';
import { SquadDiscover } from './SquadDiscover';
import { SquadInvitations } from './SquadInvitations';
import { SquadSide } from './SquadSide';
import { type AskToJoin, type Room, type Squad, type SquadLive, type SquadState, useSquad } from './useSquad';
import { Maple, Space } from '@/constants/maple';
import { Overlay } from '@/constants/palette';

/** The squad reference's desktop panel (x 16–1172 of 1536), laid out in its pixels. */
const SQUAD_REF_WIDTH = 1156;
const BODY = Maple.body;

function ChatCard({ room, s, phone = false }: { room: Room; s: SquadState; phone?: boolean }) {
  return (
    <View style={[styles.card, styles.chatCard, phone && styles.chatCardP]}>
      <CardHead
        icon={room.icons.chat}
        title="Squad Chat"
        right={
          s.tab === 'Chat' ? null : (
            <Pressable onPress={() => s.setTab('Chat')} accessibilityRole="button" accessibilityLabel="Open the full chat" hitSlop={8}>
              <Icon name="more" size={16} color={BODY} />
            </Pressable>
          )
        }
      />
      <SquadChat s={s} phone={phone} onAttach={() => void s.attach()} />
    </View>
  );
}

function DeskContent({ room, s, ask }: { room: Room; s: SquadState; ask?: AskToJoin }) {
  switch (s.tab) {
    case 'Overview':
      return (
        <View style={styles.grid}>
          <View style={styles.colAB}>
            <View style={styles.row}>
              <View style={styles.colA}>
                <GoalCard room={room} s={s} />
              </View>
              <View style={styles.flex}>
                <StreakCard room={room} s={s} />
              </View>
            </View>
            <MainDiscussion from={s.squad.from_class} phone={false} />
            <ChatCard room={room} s={s} />
          </View>
          <View style={styles.colC}>
            <Leaderboard room={room} s={s} />
            <Sessions room={room} s={s} />
            <Resources room={room} s={s} />
          </View>
        </View>
      );
    case 'Chat':
      return <ChatCard room={room} s={s} />;
    case 'Study Sessions':
      return <Sessions room={room} s={s} />;
    case 'Resources':
      return <Resources room={room} s={s} />;
    case 'Tasks':
      return <Tasks s={s} />;
    case 'Members':
      return <Members s={s} />;
    case 'Settings':
      return <Settings s={s} />;
    case 'Discover Squads':
      return <SquadDiscover squads={room.discover} s={s} ask={ask} />;
  }
}

function PhoneContent({ room, s, ask }: { room: Room; s: SquadState; ask?: AskToJoin }) {
  switch (s.tab) {
    case 'Chat':
      return <ChatCard room={room} s={s} phone />;
    case 'Tasks':
      return <Tasks s={s} />;
    case 'Members':
      return <Members s={s} />;
    case 'Study Sessions':
      return <Sessions room={room} s={s} />;
    case 'Resources':
      return <Resources room={room} s={s} />;
    case 'Settings':
      return <Settings s={s} />;
    case 'Discover Squads':
      return <SquadDiscover squads={room.discover} s={s} ask={ask} phone />;
    default:
      return (
        <>
          <MainDiscussion from={s.squad.from_class} phone />
          <GoalCard room={room} s={s} phone />
          <StreakCard room={room} s={s} />
          <Leaderboard room={room} s={s} limit={4} />
          <Sessions room={room} s={s} limit={1} />
        </>
      );
  }
}

function Toast({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <View style={styles.toast} pointerEvents="none" accessibilityLiveRegion="polite">
      <Text style={styles.toastText}>{text}</Text>
    </View>
  );
}

/** The Study Squad room for one squad. Rendered by /learn/squads and /learn/squads/[id]. */
export function SquadRoom({ room, squad, avatar, live }: { room: Room; squad: Squad; avatar?: Picture; live?: SquadLive }) {
  const s = useSquad(room, squad, live);
  const { wide } = useShell();
  const width = useContentWidth();
  const invited = (phone: boolean) => (live && s.tab === 'Overview' ? <SquadInvitations phone={phone} /> : null);
  const leaving = s.leaving ? <LeaveSquad name={squad.name} until={squad.rejoin_by ?? ''} onLeave={s.leave} onClose={() => s.askToLeave(false)} /> : null;
  if (!wide)
    return (
      <View style={styles.phoneRoot}>
        <TypingScroll automaticallyAdjustKeyboardInsets contentContainerStyle={styles.phone} keyboardShouldPersistTaps="handled">
          <Hero room={room} s={s} phone />
          <Tabs s={s} phone />
          {invited(true)}
          <PhoneContent room={room} s={s} ask={live?.ask} />
          {s.tab === 'Discover Squads' ? null : (
            <Pressable style={styles.otherSquads} onPress={() => s.setTab('Discover Squads')} accessibilityRole="button">
              <Text style={styles.otherText}>Other squads</Text>
              <Icon name="chevronRight" size={14} color={Maple.blue} />
            </Pressable>
          )}
        </TypingScroll>
        <Toast text={s.toastText} />
        {leaving}
      </View>
    );
  return (
    <View style={styles.flex}>
      <ScrollView automaticallyAdjustKeyboardInsets style={styles.deskBg} contentContainerStyle={styles.deskWrap} keyboardShouldPersistTaps="handled">
        <RefScale width={pageContentWidth(width)} refWidth={SQUAD_REF_WIDTH}>
          <View style={styles.canvas}>
            <View style={styles.left}>
              <SquadSide room={room} s={s} />
            </View>
            <View style={styles.main}>
              <Hero room={room} s={s} />
              <Tabs s={s} />
              <View style={styles.content}>
                {invited(false)}
                <DeskContent room={room} s={s} ask={live?.ask} />
              </View>
            </View>
          </View>
        </RefScale>
      </ScrollView>
      <Toast text={s.toastText} />
      {leaving}
    </View>
  );
}

/** Shown when a link names a squad the learner isn't in. */
export function NoSquad() {
  return (
    <View style={styles.missing}>
      <Text style={styles.missingTitle}>We couldn’t find that squad</Text>
      <Pressable onPress={() => router.replace('/learn/squads')} accessibilityRole="link">
        <Text style={styles.otherText}>Go to my squads</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  deskBg: { backgroundColor: Maple.canvas },
  deskWrap: { alignItems: 'center', paddingVertical: 16 },
  canvas: { width: SQUAD_REF_WIDTH, flexDirection: 'row', gap: 10 },
  left: { width: 206 },
  main: { flex: 1, borderRadius: 10, backgroundColor: Maple.canvas, overflow: 'hidden' },
  content: { padding: 8, gap: 8 },
  grid: { flexDirection: 'row', gap: 8 },
  colAB: { flex: 1, gap: 10 },
  row: { flexDirection: 'row', gap: 10 },
  colA: { width: 404 },
  colC: { width: 276, gap: 10 },
  card: { borderRadius: 13, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  chatCard: { minHeight: 540, gap: 6, padding: 14 },
  chatCardP: { minHeight: 0 },
  phoneRoot: { flex: 1, backgroundColor: Maple.canvas },
  phone: { gap: 12, padding: Space.md, paddingBottom: 110 },
  otherSquads: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10 },
  otherText: { fontSize: 12.5, fontWeight: '500', color: Maple.blue },
  toast: { position: 'absolute', left: 16, right: 16, bottom: 96, alignItems: 'center' },
  toastText: { maxWidth: 520, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, backgroundColor: Overlay.tint0B1424A92, fontSize: 13, color: Maple.surface, textAlign: 'center', overflow: 'hidden' },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: Maple.surface },
  missingTitle: { fontSize: 17, fontWeight: '700', color: Maple.navy },
});
