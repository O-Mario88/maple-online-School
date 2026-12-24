import { Image } from '@/components/picture';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import type { IconName } from '@/lib/icons';

import { invite } from './SquadCards';
import type { Room, SquadState, SquadTab } from './useSquad';
import { Maple } from '@/constants/maple';

const INK = Maple.navy;
const NAVY = Maple.blueHover;
const BODY = Maple.body;
const BLUE = Maple.blue;

export const openSquad = (id: string) => router.push({ pathname: '/learn/squads/[id]', params: { id } });

/**
 * The menu holds My Squad and Study Squads, which opens the tab of the class's squads (Edwin, 24 December 2026). A
 * squad is made by the class's teacher, who places the learners, so there is no code to join by and none to create.
 */
const MENU: readonly { label: string; icon: IconName; tab: SquadTab }[] = [
  { label: 'My Squad', icon: 'clipboard', tab: 'Overview' },
  { label: 'Study Squads', icon: 'search', tab: 'Discover Squads' },
];

export function SquadSide({ room, s }: { room: Room; s: SquadState }) {
  const a = s.squad.activity;
  const stats = [
    { n: a.questions, label: 'Questions Solved', icon: room.activityIcons.questions },
    { n: a.sessions, label: 'Study Sessions', icon: room.activityIcons.sessions },
    { n: a.resources, label: 'Resources Shared', icon: room.activityIcons.resources },
    { n: a.messages, label: 'Messages', icon: room.activityIcons.messages },
  ];
  const actions: readonly { label: string; icon: IconName; go: () => void }[] = [
    { label: 'Start Study Session', icon: 'video', go: () => router.push('/learn/live-room') },
    { label: 'Share Resource', icon: 'upload', go: () => s.setTab('Resources') },
    { label: 'Create Squad Task', icon: 'check', go: () => s.setTab('Tasks') },
    ...(s.canInvite ? [{ label: 'Invite Members', icon: 'people' as const, go: () => invite(s) }] : []),
  ];
  return (
    <View style={styles.side}>
      <View style={styles.panel}>
        <View style={styles.brand}>
          <Image decorative source={room.headerIcon} style={styles.brandIcon} contentFit="contain" />
          <Text style={styles.brandText}>Study Squads</Text>
        </View>
        {MENU.map((m) => {
          const on = (m.tab === 'Discover Squads') === (s.tab === 'Discover Squads');
          return (
            <Pressable key={m.label} style={[styles.menuItem, on && styles.menuOn]} onPress={() => s.setTab(m.tab)} accessibilityRole="button" accessibilityState={{ selected: on }}>
              <Icon name={m.icon} size={17} color={on ? BLUE : Maple.body} />
              <Text style={[styles.menuText, on && styles.menuTextOn]}>{m.label}</Text>
            </Pressable>
          );
        })}
        <View style={styles.headRow}>
          <Text style={styles.head}>My Squads</Text>
          <Pressable onPress={() => s.setTab('Discover Squads')} accessibilityRole="link" hitSlop={6}>
            <Text style={styles.link}>See All</Text>
          </Pressable>
        </View>
        {room.squads.map((q) => {
          const on = q.id === s.squad.id;
          return (
            <Pressable key={q.id} style={[styles.squad, on && styles.squadOn]} onPress={() => (on ? s.setTab('Overview') : openSquad(q.id))} accessibilityRole="link" accessibilityState={{ selected: on }}>
              <Image decorative source={q.icon} style={styles.squadIcon} contentFit="contain" />
              <Text style={[styles.squadName, on && styles.squadNameOn]} numberOfLines={1}>
                {q.name}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.panel}>
        <View style={styles.headRow}>
          <Text style={styles.headBig}>Squad Activity</Text>
          <Text style={styles.chip}>This Week</Text>
        </View>
        {stats.map((x) => (
          <View key={x.label} style={styles.stat}>
            <Image decorative source={x.icon} style={styles.statIcon} contentFit="contain" />
            <View>
              <Text style={styles.statN}>{x.n}</Text>
              <Text style={styles.statLabel}>{x.label}</Text>
            </View>
          </View>
        ))}
      </View>
      <View style={styles.panel}>
        <Text style={styles.headBig}>Quick Actions</Text>
        {actions.map((x) => (
          <Pressable key={x.label} style={styles.action} onPress={x.go} accessibilityRole="button">
            <Icon name={x.icon} size={15} color={BLUE} />
            <Text style={styles.actionText}>{x.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  side: { gap: 10 },
  panel: { gap: 4, padding: 12, borderRadius: 13, backgroundColor: Maple.surface, borderWidth: 1, borderColor: Maple.border },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  brandIcon: { width: 40, height: 40 },
  brandText: { fontSize: 18, fontWeight: '700', color: NAVY },
  menuItem: { height: 34, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10, borderRadius: 6 },
  menuOn: { backgroundColor: Maple.blueSelected },
  menuText: { fontSize: 13, color: Maple.navy },
  menuTextOn: { fontWeight: '500', color: BLUE },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, marginBottom: 6 },
  head: { fontSize: 13, fontWeight: '700', color: NAVY },
  headBig: { fontSize: 15, fontWeight: '700', color: NAVY },
  link: { fontSize: 11, color: BLUE },
  chip: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, borderWidth: 1, borderColor: Maple.blueLine, fontSize: 10, color: INK },
  squad: { height: 40, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 6, borderRadius: 6 },
  squadOn: { backgroundColor: Maple.blueSelected },
  squadIcon: { width: 30, height: 30 },
  squadName: { flex: 1, fontSize: 12, color: Maple.navy, letterSpacing: -0.15 },
  squadNameOn: { fontSize: 12, fontWeight: '600', color: NAVY, letterSpacing: -0.15 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  statIcon: { width: 32, height: 32 },
  statN: { fontSize: 16, fontWeight: '700', color: INK },
  statLabel: { fontSize: 10.5, color: BODY },
  action: { height: 34, flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4, paddingHorizontal: 12, borderRadius: 6, backgroundColor: Maple.blueSoft },
  actionText: { fontSize: 12, fontWeight: '500', color: BLUE },
});
