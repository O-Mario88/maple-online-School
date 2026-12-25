/**
 * One project team in Marking (docs/curriculum-cbc.md §9, part 5b): its members and what each did, its proposal,
 * milestones, journal and final report, with the teacher's decision wherever the team waits for one. Once the final
 * report is in, the teacher returns it to the team or assesses each member on their own against the rubric.
 */
import { type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Avatar, Badge, Body, Button, Card, ErrorText, Field, Grid, Loading, Type } from '@/components/ui';
import { Maple, Space } from '@/constants/maple';
import { WORK_BADGES, latestReview, milestoneRows, teacherTasks, teamBadge, type ProjectReview } from '@/features/learner/subjects/project';
import { dayMonthYear } from '@/lib/format/dates';
import { toast } from '@/lib/toast';

import { AssessMembers } from './AssessMembers';
import { Answer } from './AssessWork';
import { Defences } from './MemberDefence';
import { MILESTONE_EVIDENCE_LABELS, PROJECT_TYPE_LABELS } from './project-form';
import { useStaffTeam, useTeamReview, type StaffTeam } from './projects-api';

export function TeamReview({ id, waiting, onDone }: { id: number; waiting: number; onDone: () => void }) {
  const team = useStaffTeam(id);
  if (!team.data) return team.error ? <ErrorText message={team.error.message} /> : <Loading label="Loading the team" />;
  return <Review team={team.data} waiting={waiting} onDone={onDone} />;
}

/** "Bean team", or the learner's name for an individual project. */
export const teamName = (t: Pick<StaffTeam, 'name' | 'members'>) => t.name || t.members.map((m) => m.name).join(', ') || 'Team';

function Review({ team, waiting, onDone }: { team: StaffTeam; waiting: number; onDone: () => void }) {
  const a = team.activity;
  const brief = a.project;
  const tasks = teacherTasks(team);
  const review = useTeamReview(team.id);
  const badge = teamBadge(team.status);
  const name = teamName(team);
  if (!brief) return null;

  const decideProposal = async (decision: 'approved' | 'returned', feedback: string) => {
    await review.proposal.mutateAsync({ decision, feedback });
    toast(decision === 'approved' ? `Approved ${name}’s proposal.` : `Returned ${name}’s proposal.`);
  };
  const decideMilestone = (milestone: number) => async (decision: 'accepted' | 'needs_work', feedback: string) => {
    await review.milestone.mutateAsync({ id: milestone, body: { decision, feedback } });
    toast(decision === 'accepted' ? 'Milestone accepted.' : 'Sent back with your feedback.');
  };

  return (
    <Grid min={360}>
      <Card title={name} subtitle={`${a.title} · ${a.class_name} · ${a.subject_name}`} action={<Avatar name={name} size={36} />}>
        <View style={st.badges}>
          <Badge label={brief.grouping === 'group' ? 'Group project' : 'Project'} tone="accent" />
          <Badge label={PROJECT_TYPE_LABELS[brief.type]} />
          {badge ? <Badge label={badge.label} tone={badge.tone} /> : null}
        </View>
        <Section title="Members">
          {team.members.map((m) => (
            <View key={m.learner_id} style={st.member}>
              <Type role="label">
                {m.name}
                {m.responsibility ? ` · ${m.responsibility}` : ''}
              </Type>
              {m.contribution ? <Body>{m.contribution}</Body> : <Body muted>Hasn’t described their contribution yet.</Body>}
              {tasks.final ? null : <Defences team={team} member={m} />}
            </View>
          ))}
        </Section>
        {brief.proposal_required ? (
          <Section title="Proposal">
            <Answer label="Title" text={team.proposal.title} />
            <Answer label="Aim" text={team.proposal.aim} />
            <Answer label="Method" text={team.proposal.method} />
            <Answer label="Resources" text={team.proposal.resources} />
            <LastWord review={latestReview(team, 'proposal')} />
            {tasks.proposal ? <Decide yes="Approve Proposal" no="Return Proposal" onYes={(f) => decideProposal('approved', f)} onNo={(f) => decideProposal('returned', f)} /> : null}
          </Section>
        ) : null}
        <Section title="Milestones">
          {milestoneRows(brief, team).map((r) => (
            <View key={r.milestone.id} style={st.member}>
              <View style={st.head}>
                <Type role="label">
                  {r.milestone.position}. {r.milestone.title}
                </Type>
                {r.work ? <Badge label={WORK_BADGES[r.work.status].label} tone={WORK_BADGES[r.work.status].tone} /> : <Badge label="Not started" />}
              </View>
              <Type role="meta">{MILESTONE_EVIDENCE_LABELS[r.milestone.evidence_kind]}</Type>
              {r.work?.evidence ? <Body>{r.work.evidence}</Body> : null}
              {r.work ? <Type role="meta">Saved by {r.work.saved_by}, {dayMonthYear(r.work.saved_at)}</Type> : null}
              <LastWord review={r.feedback} />
              {tasks.milestones.includes(r.milestone.id) ? <Decide yes="Accept" no="Ask for More" onYes={(f) => decideMilestone(r.milestone.id)('accepted', f)} onNo={(f) => decideMilestone(r.milestone.id)('needs_work', f)} /> : null}
            </View>
          ))}
        </Section>
        {team.journal.length > 0 ? (
          <Section title="Project journal">
            {team.journal.map((j) => (
              <View key={j.id} style={st.member}>
                <Type role="meta">
                  {j.author}, {dayMonthYear(j.created_at)}
                </Type>
                <Body>{j.body}</Body>
              </View>
            ))}
          </Section>
        ) : null}
        {team.final_report ? (
          <Section title={team.final_submissions > 1 ? `Final report (hand-in ${team.final_submissions})` : 'Final report'}>
            <Body>{team.final_report}</Body>
            <LastWord review={latestReview(team, 'final')} />
          </Section>
        ) : null}
        <ErrorText message={review.proposal.error?.message ?? review.milestone.error?.message} />
      </Card>
      {tasks.final ? (
        <AssessMembers team={team} onDone={onDone} />
      ) : (
        <Card title="What happens next" icon="clipboard">
          <Body>
            {team.status === 'completed'
              ? team.members.every((m) => m.attempt_status === 'assessed')
                ? 'Every member is assessed.'
                : 'Everyone who gave something of their own is assessed.'
              : 'Once the team hands in its final report, you assess each member here on their own against the rubric.'}
          </Body>
          <Type role="meta">{waiting === 1 ? 'This is the only team waiting.' : `${waiting} teams waiting, oldest first.`}</Type>
        </Card>
      )}
    </Grid>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={st.section}>
      <Type role="cardTitle">{title}</Type>
      {children}
    </View>
  );
}

/** The teacher's last feedback on a stage, when there is some. */
function LastWord({ review }: { review: ProjectReview | null }) {
  if (!review?.feedback) return null;
  return (
    <View style={st.feedback}>
      <Type role="meta">
        {review.reviewer}, {dayMonthYear(review.reviewed_at)}
      </Type>
      <Body>{review.feedback}</Body>
    </View>
  );
}

interface DecideProps {
  yes: string;
  no: string;
  onYes: (feedback: string) => Promise<void>;
  onNo: (feedback: string) => Promise<void>;
}

/** Feedback and a two-way decision; sending work back needs words. */
export function Decide({ yes, no, onYes, onNo }: DecideProps) {
  const [feedback, setFeedback] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const run = async (fn: (f: string) => Promise<void>, needsWords: boolean) => {
    if (needsWords && !feedback.trim()) {
      setProblem('Say what the team should change.');
      return;
    }
    try {
      await fn(feedback.trim());
      setFeedback('');
    } catch {
      // The API's reason shows under the team.
    }
  };
  return (
    <View style={st.decide}>
      <Field label="Feedback to the team" hint="Needed when you send it back." value={feedback} onChangeText={(f) => { setFeedback(f); setProblem(null); }} multiline maxLength={5000} />
      <ErrorText message={problem} />
      <View style={st.actions}>
        <Button label={no} variant="secondary" icon="undo" onPress={() => run(onNo, true)} busyLabel="Sending…" />
        <Button label={yes} icon="check" onPress={() => run(onYes, false)} busyLabel="Saving…" />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  section: { gap: Space.sm, paddingTop: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
  member: { gap: Space.xxs },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Space.xs },
  feedback: { gap: Space.xxs, paddingLeft: Space.sm, borderLeftWidth: 2, borderLeftColor: Maple.border },
  decide: { gap: Space.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: Space.xs },
});
