/**
 * A person's school invitations, for someone who already had a Maple account when a school invited them (Edwin, 22
 * Dec 2026). The invitation notice and email open this page. There is no approved mockup for it, so it is drawn only
 * from the shared UI pieces, like the inbox.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Card, EmptyState, ErrorText, Loading, Screen } from '@/components/ui';
import { Spacing, type Theme, Type } from '@/constants/theme';
import { useStyles } from '@/hooks/use-styles';
import { roleLabel } from '@/lib/school/roster';
import type { SchoolMember } from '@/lib/school/types';

import { type Answer, type LearnerInvitation, useAnswerInvitation, useAnswerLearnerInvitation, useLearnerInvitations, useMyInvitations } from './invitations-api';

/** What the reader is told once they have answered for a learner. */
function answered(v: LearnerInvitation, status: 'waiting' | 'joined' | 'declined'): string {
  if (status === 'declined') return `You declined the invitation from ${v.school}.`;
  if (status === 'joined') return v.yours ? `You have joined ${v.school}.` : `${v.learner} has joined ${v.school}.`;
  return v.yours ? `You join ${v.school} once your parent agrees too.` : `${v.learner} joins ${v.school} once they accept too.`;
}

/** Whose invitation it is and what it still waits for: "To join S1. Your parent has to agree too." */
export function learnerLine(v: LearnerInvitation): string {
  const into = v.class ? ` in ${v.class}` : '';
  if (v.yours) return `To join as a learner${into}.${v.needs_parent && !v.parent_agreed ? ' Your parent has to agree too.' : ''}`;
  return `For ${v.learner} to join as a learner${into}.${v.learner_agreed ? '' : ` ${v.learner} has to accept too.`}`;
}

export function InvitationsScreen() {
  const { styles } = useStyles(makeStyles);
  const invitations = useMyInvitations();
  const learners = useLearnerInvitations();
  const answer = useAnswerInvitation();
  const answerLearner = useAnswerLearnerInvitation();
  const [done, setDone] = useState<string | null>(null);

  const reply = async (invite: SchoolMember, choice: Answer) => {
    setDone(null);
    await answer.mutateAsync({ id: invite.id, answer: choice });
    setDone(choice === 'accept' ? `You have joined ${invite.institution_name}.` : `You declined the invitation from ${invite.institution_name}.`);
  };
  const replyLearner = async (v: LearnerInvitation, choice: Answer) => {
    setDone(null);
    setDone(answered(v, await answerLearner.mutateAsync({ id: v.id, answer: choice })));
  };
  const rows = [
    ...(learners.data ?? []).map((v) => {
      const said = v.yours ? v.learner_agreed : v.parent_agreed;
      return { key: `learner-${v.id}`, school: v.school, line: learnerLine(v), message: v.message, said, onAnswer: (choice: Answer) => replyLearner(v, choice) };
    }),
    ...(invitations.data ?? []).map((m) => ({
      key: `member-${m.id}`, school: m.institution_name, line: `Invited as ${roleLabel(m.role)}`, message: '', said: false, onAnswer: (choice: Answer) => reply(m, choice),
    })),
  ];
  const failed = invitations.error ?? learners.error;

  return (
    <Screen back title="School invitations" subtitle="Schools that have invited you or your child to join them">
      {done ? (
        <Text style={styles.done} accessibilityLiveRegion="polite">
          {done}
        </Text>
      ) : null}
      <ErrorText message={(answer.error ?? answerLearner.error)?.message} />
      {invitations.isPending || learners.isPending ? (
        <Loading label="Loading your invitations" />
      ) : failed ? (
        <ErrorText message={failed.message} />
      ) : rows.length === 0 ? (
        <EmptyState icon="mail" title="No invitations waiting" body="When a school invites you, the invitation appears here." />
      ) : (
        <Card>
          {rows.map(({ key, ...row }, i) => (
            <InvitationRow key={key} {...row} last={i === rows.length - 1} />
          ))}
        </Card>
      )}
    </Screen>
  );
}

interface RowProps {
  school: string;
  line: string;
  /** What the school wrote, if anything. */
  message: string;
  /** They have already said yes, and it waits for someone else. */
  said: boolean;
  last: boolean;
  onAnswer: (choice: Answer) => Promise<void>;
}

function InvitationRow({ school, line, message, said, last, onAnswer }: RowProps) {
  const { styles } = useStyles(makeStyles);
  // A refusal is shown at the top of the page, from the call's own state.
  const send = (choice: Answer) => onAnswer(choice).catch(() => undefined);
  return (
    <View style={[styles.row, last && styles.lastRow]}>
      <View style={styles.text}>
        <Text style={styles.school}>{school}</Text>
        <Text style={styles.role}>{line}</Text>
        {message ? <Text style={styles.role}>{`“${message}”`}</Text> : null}
        {said ? <Text style={styles.role}>You have accepted.</Text> : null}
      </View>
      <View style={styles.actions}>
        <Button label="Decline" variant="secondary" compact accessibilityLabel={`Decline the invitation from ${school}`} onPress={() => send('decline')} />
        {said ? null : <Button label="Accept" compact accessibilityLabel={`Accept the invitation from ${school}`} onPress={() => send('accept')} />}
      </View>
    </View>
  );
}

function makeStyles(t: Theme) {
  return StyleSheet.create({
    row: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.three,
      paddingVertical: Spacing.three,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: t.border,
    },
    lastRow: { borderBottomWidth: 0 },
    text: { flexShrink: 1, gap: Spacing.half },
    school: { ...Type.bodyStrong, color: t.text },
    role: { ...Type.small, color: t.textSecondary },
    actions: { flexDirection: 'row', gap: Spacing.two },
    done: { ...Type.body, color: t.text, marginBottom: Spacing.three },
  });
}
