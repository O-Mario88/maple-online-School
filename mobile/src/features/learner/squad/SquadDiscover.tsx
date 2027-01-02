/**
 * The Discover Squads tab: every study squad of the classes the learner is in, under its subject (Edwin, 24 December
 * 2026). One that is the learner's own opens; the others are named with their size, because a learner reads only the
 * squads they are in. They ask to join one with a press, and the class's teacher adds them (Edwin, 31 December 2026).
 */
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Maple } from '@/constants/maple';
import { PageButton } from '@/features/learner/activity/parts';
import type { Asking } from '@/mock/squad-room';
import { useWindowDimensions } from '@/lib/window-size';

import { SquadInvitations } from './SquadInvitations';
import { openSquad } from './SquadSide';
import type { AskToJoin, Room, SquadState } from './useSquad';

type Listed = Room['discover'][number];

const NO_SQUADS = 'Your classes have no study squads yet.';
const NOT_ASKED = 'Your request was not sent. Check your connection and try again.';
const NO_SUBJECT = 'Other squads';
const NOT_PLACED = 'You are not in a study squad yet. Ask to join one, or wait for your teacher to place you or invite you.';
/** The page's own width where it is drawn wide, and the width under which the squads stand in one column. */
const WIDE = 1100;
const ONE_COLUMN_UNDER = 900;

/** The squads under their subjects, in alphabetical order; any with no subject come last. */
export function bySubject(squads: readonly Listed[]): readonly { readonly subject: string; readonly squads: readonly Listed[] }[] {
  const subjects = [...new Set(squads.map((q) => q.subject))].sort((a, b) => Number(!a) - Number(!b) || a.localeCompare(b));
  return subjects.map((subject) => ({ subject: subject || NO_SUBJECT, squads: squads.filter((q) => q.subject === subject) }));
}

/** The learner's one press: Ask to join, and Take back while the teacher decides. */
function Ask({ q, ask }: { q: Listed; ask?: AskToJoin }) {
  // The design build has no server to say so, and keeps the learner's press itself.
  const [pressed, setPressed] = useState<Asking | null>(null);
  const [problem, setProblem] = useState('');
  const asking = pressed ?? q.asking;
  if (asking === 'no') return null;
  if (asking === 'not_now') return <Text style={styles.later}>Not now. You can ask again tomorrow.</Text>;
  const asked = asking === 'asked';
  const press = async () => {
    setProblem('');
    if (!ask) return setPressed(asked ? 'may' : 'asked');
    await ask(q.id, !asked).catch((e: unknown) => setProblem(e instanceof Error && e.message ? e.message : NOT_ASKED));
  };
  return (
    <View style={styles.ask}>
      <View style={styles.askRow}>
        {asked ? <Text style={styles.asked}>Asked</Text> : null}
        <PageButton look="quiet" label={asked ? 'Take back' : 'Ask to join'} says={asked ? `Take back your request to join ${q.name}` : `Ask to join ${q.name}`} onPress={press} />
      </View>
      {problem ? (
        <Text style={styles.problem} accessibilityRole="alert">
          {problem}
        </Text>
      ) : null}
    </View>
  );
}

function Row({ q, s, ask }: { q: Listed; s?: SquadState; ask?: AskToJoin }) {
  const size = `${q.members} of ${q.max} members${q.level ? ` • ${q.level}` : ''}${q.members >= q.max ? ' • Full' : ''}`;
  const about = (
    <>
      <Image decorative source={q.icon} style={styles.icon} contentFit="contain" />
      <View style={styles.flex}>
        <Text style={styles.name} testID="squad-name">
          {q.name}
        </Text>
        <Text style={styles.size}>{size}</Text>
      </View>
    </>
  );
  if (!q.mine) {
    return (
      <View style={styles.row}>
        {about}
        <Ask q={q} ask={ask} />
      </View>
    );
  }
  return (
    <Pressable style={styles.row} onPress={() => (s && q.id === s.squad.id ? s.setTab('Overview') : openSquad(q.id))} accessibilityRole="link" accessibilityLabel={`${q.name}, ${size}, my squad`}>
      {about}
      <Text style={styles.mine}>My squad</Text>
      <Icon name="chevronRight" size={14} color={Maple.body} />
    </Pressable>
  );
}

/** `s` is the squad's page the list is a tab of; a learner in no squad has none. */
export function SquadDiscover({ squads, s, ask, phone = false }: { squads: readonly Listed[]; s?: SquadState; ask?: AskToJoin; phone?: boolean }) {
  const groups = bySubject(squads);
  return (
    <View style={styles.card}>
      <Text style={styles.title} accessibilityRole="header" aria-level={s ? 2 : 1}>
        Discover Squads
      </Text>
      {groups.length === 0 ? <Text style={styles.size}>{NO_SQUADS}</Text> : null}
      {groups.map((g) => (
        <View key={g.subject} style={styles.group} accessibilityLabel={`${g.subject} squads`}>
          <View style={styles.groupHead}>
            <Text style={styles.subject} accessibilityRole="header">
              {g.subject}
            </Text>
            <Text style={styles.size}>{g.squads.length === 1 ? '1 squad' : `${g.squads.length} squads`}</Text>
          </View>
          <View style={styles.rows}>
            {g.squads.map((q) => (
              <View key={q.id} style={phone ? styles.full : styles.half}>
                <Row q={q} s={s} ask={ask} />
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

/** The page of a learner who is in no squad: the same list, and who places them. */
export function NoSquadYet({ squads, ask }: { squads: readonly Listed[]; ask?: AskToJoin }) {
  const { width } = useWindowDimensions();
  return (
    <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={styles.page} contentContainerStyle={styles.pageIn}>
      <Text style={styles.notPlaced}>{NOT_PLACED}</Text>
      <SquadInvitations phone={width < ONE_COLUMN_UNDER} />
      <SquadDiscover squads={squads} ask={ask} phone={width < ONE_COLUMN_UNDER} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Maple.canvas },
  pageIn: { width: '100%', maxWidth: WIDE, alignSelf: 'center', gap: 12, padding: 16, paddingBottom: 110 },
  notPlaced: { fontSize: 13, color: Maple.body },
  flex: { flex: 1 },
  card: { gap: 18, padding: 14, borderRadius: 13, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  title: { fontSize: 15, fontWeight: '700', color: Maple.blueHover },
  group: { gap: 8 },
  groupHead: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  subject: { fontSize: 13, fontWeight: '700', color: Maple.blueHover },
  rows: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  half: { width: '49%' },
  full: { width: '100%' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: Maple.border },
  icon: { width: 30, height: 30 },
  name: { fontSize: 13, fontWeight: '600', color: Maple.blueHover },
  size: { fontSize: 11.5, color: Maple.body },
  mine: { fontSize: 11, fontWeight: '500', color: Maple.blue },
  ask: { flexShrink: 1, alignItems: 'flex-end', gap: 4 },
  askRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  asked: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, fontSize: 11.5, fontWeight: '600', color: Maple.warningText, backgroundColor: Maple.warningSoft },
  later: { flexShrink: 1, fontSize: 11.5, textAlign: 'right', color: Maple.body },
  problem: { fontSize: 11.5, textAlign: 'right', color: Maple.errorText },
});
