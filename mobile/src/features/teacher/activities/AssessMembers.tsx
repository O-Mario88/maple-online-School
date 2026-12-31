/**
 * Assessing a project team once its final report is in (docs/curriculum-cbc.md §9, part 5b, spec §29). Each member is
 * assessed on their own against the rubric, beside their contribution and their own view, so a group's success never
 * gives every member the same achievement. Before anyone is assessed, the teacher may instead return the report to
 * the whole team for improvement. A project that ends in a defence has each member assessed only once theirs is in.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge, Body, Button, Card, ErrorText, Field, Segmented, Type } from '@/components/ui';
import { Maple, Space } from '@/constants/maple';
import { toast } from '@/lib/toast';

import { CriterionAssess } from './AssessWork';
import { assessmentProblems, emptyAssessment, toAssessmentInput, withTeamMarks, type AssessmentDraft } from './assessment';
import { Defences, HearDefence, toHear } from './MemberDefence';
import { useAssessMember, useTeamReview, type StaffTeam } from './projects-api';

type Member = StaffTeam['members'][number];

export function AssessMembers({ team, onDone }: { team: StaffTeam; onDone: () => void }) {
  const waiting = team.members.filter((m) => m.attempt_status !== 'assessed');
  const anyAssessed = waiting.length < team.members.length;
  const [current, setCurrent] = useState<number>(waiting[0]?.learner_id ?? 0);
  const member = waiting.find((m) => m.learner_id === current) ?? waiting[0];
  return (
    <Card title="Assess each member" icon="clipboard" subtitle="Maple’s formative levels, not a national grade. Each member is assessed on their own.">
      <View style={st.badges}>
        {team.members.map((m) => (
          <Badge key={m.learner_id} label={`${m.name}: ${m.attempt_status === 'assessed' ? 'assessed' : 'waiting'}`} tone={m.attempt_status === 'assessed' ? 'good' : 'neutral'} />
        ))}
      </View>
      {waiting.length > 1 ? (
        <Segmented<string> label="Member" options={waiting.map((m) => ({ value: String(m.learner_id), label: m.name }))} value={String(member?.learner_id ?? '')} onChange={(v) => setCurrent(Number(v))} />
      ) : null}
      {member ? (
        <View key={member.learner_id} style={st.one}>
          <MemberWork team={team} member={member} />
          {toHear(team, member) ? <HearDefence team={team} member={member} /> : <AssessOne team={team} member={member} last={waiting.length === 1} onDone={onDone} />}
        </View>
      ) : null}
      {anyAssessed ? null : <ReturnToTeam team={team} onDone={onDone} />}
    </Card>
  );
}

/** What the member did, thought and defended on their own. */
function MemberWork({ team, member }: { team: StaffTeam; member: Member }) {
  return (
    <>
      <Type role="cardTitle">{member.name}</Type>
      {member.responsibility ? <Type role="meta">Responsible for: {member.responsibility}</Type> : null}
      {member.contribution ? <Body>{member.contribution}</Body> : <Body muted>Hasn’t described their contribution.</Body>}
      {member.attempt?.reflection ? <Body>Reflection: {member.attempt.reflection}</Body> : null}
      <Defences team={team} member={member} />
    </>
  );
}

function AssessOne({ team, member, last, onDone }: { team: StaffTeam; member: Member; last: boolean; onDone: () => void }) {
  const criteria = team.activity.rubric.criteria;
  const assess = useAssessMember(team.id);
  const [draft, setDraft] = useState<AssessmentDraft>(() => withTeamMarks(emptyAssessment(criteria), team.marks));
  const [problems, setProblems] = useState<string[]>([]);
  const edit = (next: AssessmentDraft) => {
    setDraft(next);
    setProblems([]);
  };
  const send = async () => {
    const wrong = assessmentProblems(draft, criteria, 'assessed', true);
    setProblems(wrong);
    if (wrong.length > 0 || !member.attempt) return;
    try {
      await assess.mutateAsync({ attempt: member.attempt.id, body: toAssessmentInput(draft, criteria, 'assessed') });
      toast(`Assessed ${member.name}.`);
      if (last) onDone();
    } catch {
      // The API's reason shows under the button.
    }
  };
  return (
    <View style={st.one}>
      {criteria.map((c) => (
        <CriterionAssess key={c.id} c={c} own={member.attempt?.self_assessment[String(c.id)]} draft={draft} onChange={edit} />
      ))}
      <Field label={`Feedback to ${member.name}`} value={draft.feedback} onChangeText={(feedback) => edit({ ...draft, feedback })} multiline maxLength={5000} />
      <ErrorText message={problems.length > 0 ? problems.join(' ') : assess.error?.message} />
      <View style={st.actions}>
        <Button label={`Assess ${member.name}`} icon="check" onPress={send} busyLabel="Saving…" />
      </View>
    </View>
  );
}

function ReturnToTeam({ team, onDone }: { team: StaffTeam; onDone: () => void }) {
  const { giveBack } = useTeamReview(team.id);
  const [feedback, setFeedback] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const send = async () => {
    if (!feedback.trim()) {
      setProblem('Say what the team should improve.');
      return;
    }
    try {
      await giveBack.mutateAsync(feedback.trim());
      toast('Final report returned to the team.');
      onDone();
    } catch {
      // The API's reason shows under the button.
    }
  };
  return (
    <View style={st.return}>
      <Type role="cardTitle">Or return the report</Type>
      <Type role="meta">Before you assess anyone, you can send the final report back to the whole team to improve.</Type>
      <Field label="What the team should improve" value={feedback} onChangeText={(f) => { setFeedback(f); setProblem(null); }} multiline maxLength={5000} />
      <ErrorText message={problem ?? giveBack.error?.message} />
      <View style={st.actions}>
        <Button label="Return to the Team" variant="secondary" icon="undo" onPress={send} busyLabel="Returning…" />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  one: { gap: Space.sm },
  return: { gap: Space.xs, paddingTop: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: Space.xs },
});
