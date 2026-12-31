/** The card that asks a learner into a study squad (approved by Edwin, 30 December 2026). Nobody joins without a yes. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Radii, Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { PageButton } from '@/features/learner/activity/parts';

import { invitationWords, type SquadInvitation, useAnswerInvitation, useSquadInvitations } from './invitations';

const FULL = 'The squad is full just now. Ask your teacher for a place.';

function Invitation({ i, phone }: { i: SquadInvitation; phone: boolean }) {
  const answer = useAnswerInvitation();
  const [problem, setProblem] = useState('');
  const words = invitationWords(i, phone);
  const say = (yes: boolean) => {
    setProblem('');
    return answer(i.id, yes ? 'accept' : 'decline').catch((e: Error) => setProblem(e.message));
  };
  return (
    <View style={styles.card} accessibilityLabel={words.title}>
      <View style={[styles.row, phone && styles.column]}>
        <View style={phone ? undefined : ui.grow}>
          <Text style={ui.title} accessibilityRole="header">
            {words.title}
          </Text>
          <Text style={ui.quiet}>{words.from}</Text>
          <Text style={[ui.text, styles.purpose]}>{words.purpose}</Text>
          <Text style={ui.quiet}>{words.instead}</Text>
        </View>
        <View style={styles.answers}>
          {i.status === 'open' ? <PageButton look="quiet" label="No, thank you" says={`No, thank you: ${i.squad}`} onPress={() => say(false)} /> : null}
          <PageButton label="Join the squad" says={`Join the squad: ${i.squad}`} disabled={i.full} onPress={() => say(true)} />
        </View>
      </View>
      {i.full || problem ? <Text style={[ui.quiet, problem !== '' && styles.problem]}>{problem || FULL}</Text> : null}
    </View>
  );
}

export function SquadInvitations({ phone }: { phone: boolean }) {
  const invitations = useSquadInvitations();
  if (invitations.length === 0) return null;
  return (
    <View style={styles.list}>
      {invitations.map((i) => (
        <Invitation key={i.id} i={i} phone={phone} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: Space.sm },
  card: { gap: Space.xs, padding: Space.md, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.blue, backgroundColor: Maple.surface },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
  column: { flexDirection: 'column', gap: Space.sm },
  purpose: { marginTop: Space.xs },
  answers: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  problem: { color: Maple.errorText },
});
