import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Body, Button, Card, Chip, ChipRow, ErrorText, Field } from '@/components/ui';
import { Spacing, type Theme, Type } from '@/constants/theme';
import { useStyles } from '@/hooks/use-styles';
import { suggestionView } from '@/lib/ops/present';
import { type Suggestion, useDecideSuggestion, useSuggestions } from '@/lib/ops/queries';
import { toast } from '@/lib/toast';
import type { TutoringPay } from '@/lib/tutoring/queries';

/**
 * The person's own suggestions from learners' risk, on their dashboard: remedial sets and check-ins for
 * class teachers, tutors for parents. Each waits for them to accept or dismiss it. The card stays out of
 * the way until there is something to suggest.
 */
export function SuggestionsCard({ title, subtitle }: { title: string; subtitle: string }) {
  const suggestions = useSuggestions();
  const decide = useDecideSuggestion();
  if (suggestions.isPending || (suggestions.isSuccess && suggestions.data.length === 0)) return null;
  // Someone at more than one school sees which school each suggestion is from.
  const schools = new Set((suggestions.data ?? []).map((s) => s.school.id));
  return (
    <Card title={title} subtitle={subtitle} icon="sparkle">
      {suggestions.isError ? <ErrorText message={suggestions.error.message} /> : null}
      {decide.isError ? <ErrorText message={decide.error.message} /> : null}
      {(suggestions.data ?? []).map((s) => (
        <SuggestionRow
          key={s.id}
          s={s}
          showSchool={schools.size > 1}
          busy={decide.isPending}
          onDecide={(action, tutor, pay) =>
            decide.mutate({ id: s.id, action, tutor, pay }, { onSuccess: () => toast(action === 'dismiss' ? 'Dismissed.' : done(s.type, s.student.name)) })
          }
        />
      ))}
    </Card>
  );
}

interface RowProps {
  s: Suggestion;
  showSchool: boolean;
  busy: boolean;
  onDecide: (action: 'accept' | 'dismiss', tutor?: number, pay?: TutoringPay) => void;
}

const firstName = (name: string) => name.split(' ')[0];

/** What accepting did, for the confirmation. */
function done(type: string, learner: string): string {
  if (type === 'remedial_set') return `Assigned to ${firstName(learner)}. It’s in their library, and they’ve been told.`;
  if (type === 'marketplace_tutor') return 'Approve the payment on your phone. Once it goes through, the tutor will set a time and you’ll both be told.';
  return 'Marked as done.';
}

/** The accept button's words for each kind of suggestion (tutors are booked one at a time instead). */
function acceptLabel(type: string, learner: string): string {
  return type === 'remedial_set' ? `Assign to ${firstName(learner)}` : 'Mark as done';
}

function SuggestionRow({ s, showSchool, busy, onDecide }: RowProps) {
  const { styles } = useStyles(makeStyles);
  const v = suggestionView(s.type, s.payload);
  // Tutors are paid there and then by mobile money; nothing is held in a wallet.
  const [pay, setPay] = useState<TutoringPay>({ method: 'mtn_momo', phone: '' });
  return (
    <View style={styles.item}>
      <Text style={styles.title}>{`${s.student.name} · ${v.title}`}</Text>
      {showSchool ? <Text style={styles.school}>{s.school.name}</Text> : null}
      {v.detail ? <Body muted>{v.detail}</Body> : null}
      {v.lines.map((line) => (
        <Text key={line} style={styles.line}>{`• ${line}`}</Text>
      ))}
      {v.choices.length > 0 ? (
        <>
          <ChipRow>
            <Chip label="MTN Mobile Money" selected={pay.method === 'mtn_momo'} onPress={() => setPay({ ...pay, method: 'mtn_momo' })} />
            <Chip label="Airtel Money" selected={pay.method === 'airtel_money'} onPress={() => setPay({ ...pay, method: 'airtel_money' })} />
          </ChipRow>
          <Field label="Mobile Money number that pays" value={pay.phone} onChangeText={(phone) => setPay({ ...pay, phone })} keyboardType="phone-pad" placeholder="+256 772 000 111" />
        </>
      ) : null}
      {v.choices.map((c) => (
        <View key={c.id} style={styles.choice}>
          <Text style={[styles.line, styles.flex]}>{c.label}</Text>
          <Button label="Book and pay" compact disabled={busy || pay.phone.trim() === ''} onPress={() => onDecide('accept', c.id, pay)} />
        </View>
      ))}
      <View style={styles.actions}>
        {v.choices.length === 0 ? <Button label={acceptLabel(s.type, s.student.name)} compact disabled={busy} onPress={() => onDecide('accept')} /> : null}
        <Button label="Dismiss" variant="ghost" compact disabled={busy} onPress={() => onDecide('dismiss')} />
      </View>
    </View>
  );
}

function makeStyles(t: Theme) {
  return StyleSheet.create({
    item: { gap: Spacing.one, paddingVertical: Spacing.two, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.border },
    title: { ...Type.bodyStrong, color: t.text },
    line: { ...Type.small, color: t.text },
    school: { ...Type.caption, color: t.textSecondary },
    actions: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.one },
    choice: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
    flex: { flex: 1 },
  });
}
