/**
 * The final defence of a project, on the learner's page (docs/learning-framework.md): the question the project ends
 * with, told from the start, answered by each member for themselves once the final report is in. It is handed in once,
 * in writing here or aloud to the teacher, and the rest of the group never reads it.
 */
import { View } from 'react-native';

import { Button, ErrorText, Field, Type } from '@/components/ui';
import type { components } from '@/lib/api/schema';
import { dayMonthYear } from '@/lib/format/dates';
import { useKeptText } from '@/lib/work/kept-words';

import { Block, st } from './ActivityWorkspace';
import type { ProjectWorkApi } from './ProjectSteps';

export type ProjectDefence = components['schemas']['ProjectDefence'];

interface DefenceProps {
  question: string;
  defence: ProjectDefence | null;
  team: number;
  /** Whether the final report is in and this learner may still answer. */
  open: boolean;
  /** Whether a teacher reads the team's work. */
  reviewed: boolean;
  work: Pick<ProjectWorkApi, 'defend'>;
}

export function Defence({ team, question, defence, open, reviewed, work }: DefenceProps) {
  const [text, setText] = useKeptText(open ? `project.${team}.defence` : null, '');
  const handIn = async () => {
    await work.defend.mutateAsync(text.trim());
    setText('');
  };
  // A record that none was given gives way to the learner's own answer while they may still give one.
  if (defence && !(open && defence.mode === 'not_given')) {
    return (
      <Block title="Your final defence">
        <Type role="label">{defence.question}</Type>
        <Type role="body">{defence.answer}</Type>
        <Type role="meta">{defenceLine(defence)}</Type>
      </Block>
    );
  }
  if (!open) {
    return (
      <Block title="Your final defence">
        <Type role="label">{question}</Type>
        <Type role="meta">You answer this yourself once the final report is handed in.</Type>
      </Block>
    );
  }
  return (
    <Block title="Your final defence">
      {defence ? <Type role="meta">{`${defenceLine(defence)}: ${defence.answer} You can still answer until you are assessed.`}</Type> : null}
      <Field
        label={question}
        hint={reviewed ? 'Answer in your own words, here or aloud to your teacher. Your classmates don’t read it, and you hand it in once.' : 'Answer in your own words. You hand it in once.'}
        value={text}
        onChangeText={setText}
        multiline
        maxLength={4000}
      />
      <ErrorText message={work.defend.error?.message} />
      <View style={st.actions}>
        <Button label="Hand In Your Defence" icon="check" busyLabel="Handing in…" disabled={!text.trim()} onPress={handIn} />
      </View>
    </Block>
  );
}

/** "Told to Sarah Namuli, 12 Feb 2027", "Handed in 12 Feb 2027" or "No defence given, 12 Feb 2027". */
export function defenceLine(d: ProjectDefence): string {
  const day = dayMonthYear(d.created_at);
  if (d.mode === 'written') return `Handed in ${day}`;
  if (d.mode === 'not_given') return `No defence given, ${day}`;
  return d.recorded_by ? `Told to ${d.recorded_by}, ${day}` : `Told to a teacher, ${day}`;
}
