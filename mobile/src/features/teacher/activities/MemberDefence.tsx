/**
 * A member's final defence as the teacher reads it (docs/learning-framework.md): every defence they gave, each beside
 * the question asked, and, while one is still owed, a place to write down what the learner said aloud or why there is
 * none. A member is assessed only once one or the other stands for the final report the team handed in last. A member
 * of a group who has given nothing of their own is asked too, whether or not the project ends in a question.
 */
import { useState } from 'react';
import { View } from 'react-native';

import { Body, Button, ErrorText, Field, Type } from '@/components/ui';
import { Space } from '@/constants/maple';
import { defenceLine } from '@/features/learner/subjects/ProjectDefence';
import { toast } from '@/lib/toast';

import { useHearDefence, type StaffTeam } from './projects-api';

type Member = StaffTeam['members'][number];

/** Whether the member still owes the defence of the report the team handed in last. */
export function owesDefence(team: Pick<StaffTeam, 'activity' | 'final_submissions'>, member: Pick<Member, 'defences'>): boolean {
  if (!team.activity.project?.defence_question) return false;
  return !(member.defences ?? []).some((d) => d.submission === team.final_submissions);
}

/** What a teacher asks a member of a project with no question of its own; the API keeps the same words. */
const OWN_PART_QUESTION = 'What was your own part in this project?';

/** Whether the teacher still has to hear from the member before assessing them. */
export function toHear(team: Pick<StaffTeam, 'activity' | 'final_submissions'>, member: Pick<Member, 'defences' | 'own_part'>): boolean {
  return owesDefence(team, member) || member.own_part === false;
}

function whyHear(team: StaffTeam, member: Member): string {
  if (member.own_part !== false || owesDefence(team, member)) return `${member.name} hasn’t answered yet. You assess them once their defence is in, in writing or aloud.`;
  const absent = (member.defences ?? []).some((d) => d.submission === team.final_submissions);
  if (absent) return `${member.name} gave nothing of their own, so they aren’t assessed, and the group doesn’t wait for them. If they answer later, write it down here.`;
  return `${member.name} hasn’t given anything of their own yet, and the group’s work can’t show what they can do. Ask them, or wait for them to write what they did.`;
}

/** The member's defences, the latest first; one of an earlier report says so. */
export function Defences({ team, member }: { team: Pick<StaffTeam, 'final_submissions'>; member: Member }) {
  return (member.defences ?? []).map((d) => (
    <View key={d.submission} style={{ gap: Space.xxs }}>
      <Type role="label">{d.submission === team.final_submissions ? 'Final defence' : `Defence of hand-in ${d.submission}`}</Type>
      <Type role="meta">{d.question}</Type>
      <Body>{d.answer}</Body>
      <Type role="meta">{defenceLine(d)}</Type>
    </View>
  ));
}

export function HearDefence({ team, member }: { team: StaffTeam; member: Member }) {
  const hear = useHearDefence(team.id);
  const [said, setSaid] = useState('');
  const keep = async (given: boolean) => {
    try {
      await hear.mutateAsync({ learner: member.learner_id, text: said.trim(), given });
      toast(given ? `Kept ${member.name}’s defence.` : `Recorded that ${member.name} gave no defence.`);
    } catch {
      // The API's reason shows under the field.
    }
  };
  return (
    <View style={{ gap: Space.sm }}>
      <Type role="label">{team.activity.project?.defence_question || OWN_PART_QUESTION}</Type>
      <Body muted>{whyHear(team, member)}</Body>
      <Field label={`What ${member.name} said`} hint="If they answer you aloud, write down what they said. If they can’t answer, say why." value={said} onChangeText={setSaid} multiline maxLength={4000} />
      <ErrorText message={hear.error?.message} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: Space.xs }}>
        <Button label="No Defence Given" variant="secondary" busyLabel="Saving…" disabled={!said.trim()} onPress={() => keep(false)} />
        <Button label="Keep the Defence" icon="check" busyLabel="Saving…" disabled={!said.trim()} onPress={() => keep(true)} />
      </View>
    </View>
  );
}
