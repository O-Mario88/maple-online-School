/** The paper's Submit button, which asks first where something would be lost: a timed paper, or questions left blank. */
import { useState } from 'react';

import { HandInFirst } from '@/features/learner/work/HandInFirst';
import { isAnswered } from '@/lib/exam';

import { SubmitButton } from './ExamNav';
import type { ExamState } from './useExam';

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** "2", "2 and 3" or "2, 3 and 4". */
export const listed = (ns: readonly number[]): string => (ns.length < 2 ? ns.join('') : `${ns.slice(0, -1).join(', ')} and ${ns[ns.length - 1]}`);

/** "You have 18 minutes left." while more than a minute is; the last minute is counted in seconds. */
const timeLeft = (seconds: number): string => `You have ${seconds >= 60 ? count(Math.floor(seconds / 60), 'minute') : count(seconds, 'second')} left.`;

export function PaperHandIn({ s, phone }: { s: ExamState; phone?: boolean }) {
  const [asking, setAsking] = useState(false);
  const blank = s.questions.filter((n) => !isAnswered(s.sheet.answers[n]));
  const close = () => setAsking(false);
  const handIn = () => {
    close();
    s.submit();
  };
  const says = [s.mock && !s.untimed ? timeLeft(s.left) : '', s.once ? `This is your only try at this ${s.untimed ? '' : 'timed '}paper.` : 'You can’t change your answers after this.'].filter(Boolean).join(' ');
  const handItIn = { label: blank.length > 0 ? 'Hand it in as it is' : 'Hand it in', onPress: handIn };
  return (
    <>
      <SubmitButton s={s} phone={phone} onPress={() => (s.mock || blank.length > 0 ? setAsking(true) : s.submit())} />
      <HandInFirst
        // The clock may hand the paper in while the question is open.
        visible={asking && !s.done}
        title="Hand in this paper?"
        says={says}
        blank={blank.length > 0 ? { lead: `${blank.length} of ${count(s.total, 'question')} ${blank.length === 1 ? 'has' : 'have'} no answer:`, names: `${listed(blank)}.` } : null}
        ways={
          blank.length > 0
            ? [
                {
                  label: `Go to question ${blank[0]}`,
                  onPress: () => {
                    close();
                    s.go(blank[0]);
                  },
                },
                handItIn,
              ]
            : [handItIn, { label: 'Go back to my answers', onPress: close }]
        }
        onClose={close}
      />
    </>
  );
}
