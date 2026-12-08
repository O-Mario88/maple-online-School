import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Banner, Body, Button, Card, Row } from '@/components/ui';
import { Radius, Spacing, type Theme, Type } from '@/constants/theme';
import { type IssuedBadge, useIssueBadge, useRevokeBadge } from '@/features/auth/quick/quick-api';
import { useStyles } from '@/hooks/use-styles';
import type { SchoolMember } from '@/lib/school/types';
import { toast } from '@/lib/toast';

/** "ABCDEFGHJK23" → "ABCD EFGH JK23", easier to copy onto a badge. */
const grouped = (code: string) => code.replace(/(.{4})(?=.)/g, '$1 ');

/** One learner: make them a new badge (it replaces the old one) or take their badge away. */
function BadgeRow({ school, learner, onIssued }: { school: number; learner: SchoolMember; onIssued: (b: IssuedBadge) => void }) {
  const issue = useIssueBadge();
  const revoke = useRevokeBadge();
  const make = async () => {
    const made = await issue.submit({ school, learner: learner.user });
    if (made.status === 'failed') toast(made.error.message);
    if (made.status === 'done') onIssued(made.value);
  };
  const takeAway = async () => {
    const taken = await revoke.submit({ school, learner: learner.user });
    if (taken.status === 'failed') toast(taken.error.message);
    if (taken.status === 'done') toast(`${learner.full_name}’s badge no longer signs them in.`);
  };
  return (
    <Row
      title={learner.full_name}
      detail={learner.email}
      badge={
        <View style={rowStyles.actions}>
          <Button compact variant="secondary" label="Make a badge" busyLabel="Making…" busy={issue.busy} onPress={make} />
          <Button compact variant="ghost" label="Take badge away" busy={revoke.busy} onPress={takeAway} />
        </View>
      }
    />
  );
}

/**
 * Sign-in badges for the school's learners: a learner types the badge's code and PIN on /qr-login to sign in without
 * a password. Maple keeps only hashes, so the code and PIN show here once, to write on the badge.
 */
export function BadgesCard({ school, learners }: { school: number; learners: readonly SchoolMember[] }) {
  const { styles } = useStyles(makeStyles);
  const [shown, setShown] = useState<(IssuedBadge & { name: string }) | null>(null);
  const active = learners.filter((l) => l.status === 'active');
  if (active.length === 0) return null;
  return (
    <Card title="Sign-in badges" subtitle="Learners sign in on Classroom login with their badge’s code and PIN, no password" icon="qr">
      {shown ? (
        <>
          <Banner tone="info" title={`${shown.name}’s new badge`} body="Write the code and PIN on the badge now: Maple shows them only now. Any older badge stops working." />
          <View style={styles.issued}>
            <Body muted>Code</Body>
            <Text style={styles.value} selectable>
              {grouped(shown.badge)}
            </Text>
            <Body muted>PIN</Body>
            <Text style={styles.value} selectable>
              {shown.pin}
            </Text>
          </View>
        </>
      ) : null}
      {active.map((l) => (
        <BadgeRow key={l.id} school={school} learner={l} onIssued={(b) => setShown({ ...b, name: l.full_name })} />
      ))}
    </Card>
  );
}

const rowStyles = StyleSheet.create({ actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two } });

function makeStyles(t: Theme) {
  return StyleSheet.create({
    issued: { gap: Spacing.one, padding: Spacing.three, borderRadius: Radius.md, borderWidth: 1, borderColor: t.border },
    value: { ...Type.title, color: t.text, letterSpacing: 2 },
  });
}
