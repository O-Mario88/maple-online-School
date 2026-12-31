/** Leaving a study squad the learner chose to be in (approved by Edwin, 30 December 2026). */
import { useState } from 'react';
import { Text } from 'react-native';

import { ui } from '@/features/learner/activity/page-style';
import { PageButton } from '@/features/learner/activity/parts';
import { Drawer, ProblemContext } from '@/features/teacher/marking/marking-parts';

import { dayName } from './invitations';

/** `until` is the last day the learner may come back by themselves, or '' when they would have to ask. */
export function LeaveSquad({ name, until, onLeave, onClose }: { name: string; until: string; onLeave: () => Promise<void>; onClose: () => void }) {
  const [problem, setProblem] = useState('');
  const again = until ? `You can join again until ${dayName(until)}.` : 'Ask your teacher if you want to come back.';
  const leave = () => {
    setProblem('');
    return onLeave().catch((e: Error) => setProblem(e.message));
  };
  return (
    <ProblemContext.Provider value={problem}>
      <Drawer visible title={`Leave ${name}?`} onClose={onClose}>
        <Text style={ui.text}>You stop seeing the squad’s chat, sessions and goal. Work you were given in the squad is still yours to finish.</Text>
        <Text style={ui.quiet}>{`Your teacher is told. Your marks don’t change. ${again}`}</Text>
        <PageButton block look="danger" label="Leave the squad" onPress={leave} />
        <PageButton block look="quiet" label="Stay" onPress={onClose} />
      </Drawer>
    </ProblemContext.Provider>
  );
}
