/**
 * How a learner sits a past paper, asked before the paper opens: as practice, with each solution opening as they answer,
 * or as a timed mock on the server's clock, with marks and solutions kept until they submit.
 */
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Card, ErrorText, Screen, Type } from '@/components/ui';
import { IconSize, Maple, Space } from '@/constants/maple';
import type { IconName } from '@/lib/icons';

interface SittingChoiceProps {
  title: string;
  minutes: number;
  questions: number;
  busy?: boolean;
  error?: string;
  onPractice: () => void;
  onMock: () => void;
}

export function SittingChoice({ title, minutes, questions, busy = false, error, onPractice, onMock }: SittingChoiceProps) {
  return (
    <Screen title={title} subtitle="Choose how you want to sit this paper." back>
      <View style={styles.row}>
        <Way icon="book" title="Practice" lines={['Check each answer as you go.', 'Each solution opens once you answer.', 'Leave and come back to where you stopped.']}>
          <Button label="Start practice" variant="secondary" onPress={onPractice} disabled={busy} />
        </Way>
        <Way icon="timer" title="Timed mock" lines={[`${questions} questions in ${minutes} minutes, like the exam.`, 'The clock keeps running if you leave.', 'Your marks and the solutions open when you submit.']}>
          <Button label="Start timed mock" onPress={onMock} disabled={busy} />
        </Way>
      </View>
      {error ? <ErrorText message={error} /> : null}
    </Screen>
  );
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
