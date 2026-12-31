/**
 * How a learner sits a past paper, asked before the paper opens: as practice, with each solution opening as they answer,
 * or as a timed mock on the server's clock, with marks and solutions kept until they submit. A paper a teacher set to be
 * timed offers only the mock, once, until its solutions open.
 */
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Card, ErrorText, Screen, Type } from '@/components/ui';
import { IconSize, Maple, Space } from '@/constants/maple';
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';

import { opensWords, solutionsOpen } from './live-exam';

type SetPaper = NonNullable<components['schemas']['PracticePaper']['set']>;

interface SittingChoiceProps {
  title: string;
  minutes: number;
  questions: number;
  /** A paper written to show Maple, which its exam's name would not tell. */
  sample?: boolean;
  /** A teacher set it: whether that sitting is done, when the solutions open and, for an assignment, when it is open. */
  set?: SetPaper | null;
  /** How many questions are answered in writing. */
  written?: number;
  busy?: boolean;
  error?: string;
  onPractice: () => void;
  onMock: () => void;
}

export function SittingChoice({ title, minutes, questions, written = 0, sample = false, set, busy = false, error, onPractice, onMock }: SittingChoiceProps) {
  const on = set ? solutionsOpen(set) : null;
  const opens = on ? `${on.includes('T') ? 'at' : 'on'} ${opensWords(on)}` : null;
  const work = set?.assignment;
  const untimed = work ? !work.timed : false;
  const marks = work && written > 0 ? 'Your teacher marks what you write, then sends your result.' : 'Your marks open when you submit';
  const solutions = !opens ? 'Your marks and the solutions open when you submit.' : marks.endsWith('.') ? `${marks} The solutions open ${opens}.` : `${marks}, and the solutions ${opens}.`;
  return (
    <Screen title={title} subtitle={`${sample ? 'A sample paper, not an official one. ' : ''}${invitation(set, opens)}`} back>
      <View style={styles.row}>
        {set ? null : (
          <Way icon="book" title="Practice" lines={['Check each answer as you go.', 'Each solution opens once you answer.', 'Leave and come back to where you stopped.']}>
            <Button label="Start practice" variant="secondary" onPress={onPractice} disabled={busy} />
          </Way>
        )}
        {set?.sat || (work && !work.open) ? null : (
          <Way icon="timer" title={untimed ? 'Answer the paper' : 'Timed mock'} lines={untimed && work ? [`${questions} questions. Hand it in before ${opensWords(work.closes_at)}.`, 'Your answers are kept if you leave and come back.', solutions] : [`${questions} questions in ${minutes} minutes, like the exam.`, 'The clock keeps running if you leave.', solutions]}>
            <Button label={untimed ? 'Start the paper' : 'Start timed mock'} onPress={onMock} disabled={busy} />
          </Way>
        )}
      </View>
      {error ? <ErrorText message={error} /> : null}
    </Screen>
  );
}

function invitation(set: SittingChoiceProps['set'], opens: string | null): string {
  if (!set) return 'Choose how you want to sit this paper.';
  const work = set.assignment;
  if (work && !work.sat) {
    const times = work.open ? `It closes at ${opensWords(work.closes_at)}.` : `It opens at ${opensWords(work.opens_at)} and closes at ${opensWords(work.closes_at)}.`;
    return `Your teacher set this paper to be sat once. ${times}`;
  }
  if (!set.sat) return 'Your teacher set this paper to be sat once, timed.';
  return `You have sat this paper. ${opens ? `Its solutions open ${opens}, and you can practise it then.` : ''}`;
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
