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

import { type Answer, useAnswerInvitation, useMyInvitations } from './invitations-api';

export function InvitationsScreen() {
  const { styles } = useStyles(makeStyles);
  const invitations = useMyInvitations();
  const answer = useAnswerInvitation();
  const [done, setDone] = useState<string | null>(null);

  const reply = async (invite: SchoolMember, choice: Answer) => {
    setDone(null);
    await answer.mutateAsync({ id: invite.id, answer: choice });
    setDone(choice === 'accept' ? `You have joined ${invite.institution_name}.` : `You declined the invitation from ${invite.institution_name}.`);
  };

  return (
    <Screen back title="School invitations" subtitle="Schools that have invited you to join them">
      {done ? (
        <Text style={styles.done} accessibilityLiveRegion="polite">
          {done}
        </Text>
      ) : null}
      <ErrorText message={answer.error?.message} />
      {invitations.isPending ? (
        <Loading label="Loading your invitations" />
      ) : invitations.isError ? (
        <ErrorText message={invitations.error.message} />
      ) : invitations.data.length === 0 ? (
        <EmptyState icon="mail" title="No invitations waiting" body="When a school invites you, the invitation appears here." />
      ) : (
        <Card>
          {invitations.data.map((invite, i) => (
            <InvitationRow key={invite.id} invite={invite} last={i === invitations.data.length - 1} onAnswer={(choice) => reply(invite, choice)} />
          ))}
        </Card>
      )}
    </Screen>
  );
}

interface RowProps {
  invite: SchoolMember;
  last: boolean;
  onAnswer: (choice: Answer) => Promise<void>;
}

function InvitationRow({ invite, last, onAnswer }: RowProps) {
  const { styles } = useStyles(makeStyles);
  const school = invite.institution_name;
  return (
    <View style={[styles.row, last && styles.lastRow]}>
      <View style={styles.text}>
        <Text style={styles.school}>{school}</Text>
        <Text style={styles.role}>{`Invited as ${roleLabel(invite.role)}`}</Text>
      </View>
      <View style={styles.actions}>
        <Button label="Decline" variant="secondary" compact accessibilityLabel={`Decline the invitation from ${school}`} onPress={() => onAnswer('decline')} />
        <Button label="Accept" compact accessibilityLabel={`Accept the invitation from ${school}`} onPress={() => onAnswer('accept')} />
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
