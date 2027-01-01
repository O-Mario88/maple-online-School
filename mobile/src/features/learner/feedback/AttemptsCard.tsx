/** Every time the learner handed the work in, each one to open again (approved by Edwin, 31 December 2026). */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Sheet } from '@/components/ui/Sheet';
import { Space } from '@/constants/maple';
import { FileViewerHost } from '@/features/files/FileViewerHost';
import { WorkButton } from '@/features/learner/work/WorkButton';
import { card } from '@/features/learner/work/work-style';
import { whenText } from '@/features/learner/work/workspace';
import { handInOf } from '@/features/teacher/grading/grading-data';
import { HandInWork } from '@/features/teacher/grading/HandInWork';
import { lateBy } from '@/lib/work/late';

import type { MarkedPageData } from './marked';

type Attempt = MarkedPageData['attempts'][number];

function AttemptWork({ attempt, title }: { attempt: Attempt; title: string }) {
  const work = handInOf(attempt);
  const planned = [
    ['What the task asks', attempt.understanding],
    ['Your plan', attempt.plan],
  ].filter(([, said]) => said.trim());
  return (
    <>
      {planned.map(([name, said]) => (
        <View key={name}>
          <Text style={card.name}>{name}</Text>
          <Text style={card.text}>{said.trim()}</Text>
        </View>
      ))}
      {work ? <HandInWork work={work} name="you" title={title} /> : <Text style={card.text}>{attempt.answer_text || 'No written answer was included.'}</Text>}
    </>
  );
}

export function AttemptsCard({ work, onHandIn }: { work: MarkedPageData; onHandIn: () => void }) {
  const [open, setOpen] = useState<number | null>(null);
  const newest = work.attempts.length;
  if (newest < 2) return null;
  const shown = work.attempts.find((a) => a.number === open);
  return (
    <View style={card.card}>
      <Text style={card.title} accessibilityRole="header">
        Your attempts
      </Text>
      {[...work.attempts].reverse().map((a, i) => {
        const late = lateBy(a.late_seconds);
        return (
          <View key={a.number} style={[styles.row, i > 0 && card.line]}>
            <View style={card.grow}>
              <Text style={card.name}>{`Attempt ${a.number}`}</Text>
              <Text style={card.text}>{`Handed in${a.handed_in_at ? ` ${whenText(a.handed_in_at)}` : ''}${late ? `, ${late} late` : ''}`}</Text>
            </View>
            {/* Only the newest hand-in is marked. */}
            <Text style={a.number === newest ? card.name : card.text}>{a.number === newest ? `${work.score}/${work.max_score}` : 'Not marked'}</Text>
            <WorkButton label="See What You Handed In" look="small" says={`See What You Handed In, attempt ${a.number}`} onPress={() => (a.number === newest ? onHandIn() : setOpen(a.number))} />
          </View>
        );
      })}
      <Sheet visible={shown !== undefined} title={`Attempt ${open ?? ''}`} onClose={() => setOpen(null)}>
        {shown ? <AttemptWork attempt={shown} title={work.title} /> : null}
        <FileViewerHost />
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.sm, paddingVertical: Space.sm },
});
