/** The Details tab: what the activity is, whom it is for, and the curriculum it answers to. */
import { Text } from 'react-native';

import { ui } from '@/features/learner/activity/page-style';
import { TextBox } from '@/features/learner/activity/parts';
import { SelectBox } from '@/features/teacher/marking/marking-parts';

import { DIFFICULTIES, PARTICIPATION, toggled } from './form-page';
import { FormCard, Half, Pair, TickGrid } from './form-parts';
import { SourceCard } from './SourceCard';
import type { FormState } from './useActivityForm';

export function DetailsTab({ s }: { s: FormState }) {
  const { draft, change, source } = s;
  const { lists } = source;
  const chosenClass = lists.classes.find((c) => c.key === draft.classId);
  const topic = lists.topics.find((t) => t.key === draft.topic);
  return (
    <>
      <FormCard title="Activity details" icon="clipboard">
        <TextBox label="Activity title" value={draft.title} maxLength={160} onChangeText={(title) => change({ title })} />
        <Pair>
          <Half>
            <SelectBox showLabel label="Activity type" value={draft.type} options={lists.types} onChange={(type) => change({ type })} />
          </Half>
          <Half>
            <SelectBox showLabel label="Participation" value={draft.participation} options={PARTICIPATION} onChange={(participation) => change({ participation })} />
          </Half>
        </Pair>
        <Pair>
          <Half>
            <SelectBox showLabel label="Class" value={draft.classId} options={lists.classes} onChange={(classId) => change({ classId })} />
          </Half>
          <Half>
            <SelectBox showLabel label="Subject" value={draft.subject} options={lists.subjects} onChange={(subject) => change({ subject })} />
          </Half>
        </Pair>
        <Pair>
          <Half>
            <SelectBox showLabel label="Topic" value={draft.topic} options={lists.topics} onChange={(next) => change({ topic: next })} />
          </Half>
          <Half>
            <SelectBox showLabel label="Subtopic" value={draft.subtopic} options={lists.subtopics} onChange={(subtopic) => change({ subtopic })} />
          </Half>
        </Pair>
        {chosenClass || topic ? <Text style={ui.quiet}>{[chosenClass?.programme, topic?.term].filter(Boolean).join(' · ')}</Text> : null}
        <Pair>
          <Half>
            <TextBox label="Minutes" value={draft.minutes} keyboardType="number-pad" maxLength={5} onChangeText={(minutes) => change({ minutes })} />
          </Half>
          <Half>
            <SelectBox showLabel label="Difficulty" value={draft.difficulty} options={DIFFICULTIES} onChange={(difficulty) => change({ difficulty })} />
          </Half>
        </Pair>
      </FormCard>
      <SourceCard s={s} />
      <FormCard title="Learning outcomes and skills" icon="target" note="Choose what this activity gives learners the chance to show.">
        {lists.outcomes.length > 0 ? (
          <TickGrid single label="Learning outcomes" options={lists.outcomes.map((o) => ({ ...o, detail: o.verified ? undefined : 'Not checked against the curriculum yet' }))} chosen={draft.outcomes} onToggle={(key) => change({ outcomes: toggled(draft.outcomes, key) })} />
        ) : (
          <Text style={ui.text}>Choose a topic to see its learning outcomes.</Text>
        )}
        {lists.skills.length > 0 ? (
          <TickGrid label="Generic skills" options={lists.skills.map((k) => ({ ...k, detail: k.suggested ? 'Suggested for this activity' : undefined }))} chosen={draft.skills} onToggle={(key) => change({ skills: toggled(draft.skills, key) })} />
        ) : null}
      </FormCard>
    </>
  );
}
