/**
 * How a learner sits a past paper, asked before the paper opens: as practice, with each solution opening as they answer,
 * or as a timed mock on the server's clock, with marks and solutions kept until they submit. A paper a teacher set to be
 * timed offers only the mock, once, until its solutions open.
 */
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Card, ErrorText, Screen, Type } from '@/components/ui';
import { IconSize, Maple, Space } from '@/constants/maple';
import { dayMonthYear } from '@/lib/format/dates';
import type { IconName } from '@/lib/icons';

interface SittingChoiceProps {
  title: string;
  minutes: number;
  questions: number;
  /** A paper written to show Maple, which its exam's name would not tell. */
  sample?: boolean;
  /** A teacher set it to be timed: whether that sitting is done, and the day the solutions open. */
  set?: { sat: boolean; solutions_open_on: string | null } | null;
  busy?: boolean;
  error?: string;
  onPractice: () => void;
  onMock: () => void;
}

export function SittingChoice({ title, minutes, questions, sample = false, set, busy = false, error, onPractice, onMock }: SittingChoiceProps) {
  const opens = set?.solutions_open_on ? dayMonthYear(set.solutions_open_on) : null;
  return (
    <Screen title={title} subtitle={`${sample ? 'A sample paper, not an official one. ' : ''}${invitation(set, opens)}`} back>
      <View style={styles.row}>
        {set ? null : (
          <Way icon="book" title="Practice" lines={['Check each answer as you go.', 'Each solution opens once you answer.', 'Leave and come back to where you stopped.']}>
            <Button label="Start practice" variant="secondary" onPress={onPractice} disabled={busy} />
          </Way>
        )}
        {set?.sat ? null : (
          <Way icon="timer" title="Timed mock" lines={[`${questions} questions in ${minutes} minutes, like the exam.`, 'The clock keeps running if you leave.', opens ? `Your marks open when you submit, and the solutions on ${opens}.` : 'Your marks and the solutions open when you submit.']}>
            <Button label="Start timed mock" onPress={onMock} disabled={busy} />
          </Way>
        )}
      </View>
      {error ? <ErrorText message={error} /> : null}
    </Screen>
  );
}

function invitation(set: SittingChoiceProps['set'], opens: string | null): string {
  if (!set) return 'Choose how you want to sit this paper.';
  if (!set.sat) return 'Your teacher set this paper to be sat once, timed.';
  return `You have sat this paper. ${opens ? `Its solutions open on ${opens}, and you can practise it then.` : ''}`;
}

function Way({ icon, title, lines, children }: { icon: IconName; title: string; lines: readonly string[]; children: React.ReactNode }) {
  return (
    <View style={styles.cell}>
      <Card>
        <Icon name={icon} size={IconSize.standard} color={Maple.blue} />
        <Type role="cardTitle">{title}</Type>
        <View style={styles.lines}>
          {lines.map((line) => (
            <Type key={line} role="body">
              {line}
            </Type>
          ))}
        </View>
        {children}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.md },
  cell: { flexGrow: 1, flexBasis: 280 },
  lines: { gap: Space.xs },
});
