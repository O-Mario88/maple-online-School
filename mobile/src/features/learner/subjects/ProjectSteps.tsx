/**
 * The steps of a learner's work on a project (docs/curriculum-cbc.md §9, part 5b): each milestone beside the team's
 * work and the teacher's word on it, the final report, the project journal, and the learner's own contribution with
 * their view of each criterion. A team's work is shared, so whoever in it saves last is shown; photographs, sketches
 * and video wait for uploads, so a team describes them in words.
 */
import { useState } from 'react';
import { View } from 'react-native';

import { Badge, Banner, Button, ErrorText, Field, Type } from '@/components/ui';
import { MILESTONE_EVIDENCE_LABELS } from '@/features/teacher/activities/project-form';
import { dayMonthYear, timeOfDay } from '@/lib/format/dates';
import { useKeptText } from '@/lib/work/kept-words';

import { Answer, Block, OwnView, st } from './ActivityWorkspace';
import { type ActivityAttempt, type ActivityDetail, canChange } from './activity';
import { type MilestoneRow, type ProjectBrief, type ProjectReview, type ProjectTeam, WORK_BADGES, latestReview, milestoneRows } from './project';
import type { useProjectWork } from './project-api';

export type ProjectWorkApi = ReturnType<typeof useProjectWork>;

type BannerTone = 'good' | 'warning';

const DECISIONS: Readonly<Record<ProjectReview['decision'], { label: string; tone: BannerTone }>> = {
  approved: { label: 'Approved', tone: 'good' },
  accepted: { label: 'Accepted', tone: 'good' },
  returned: { label: 'Returned', tone: 'warning' },
  needs_work: { label: 'More needed', tone: 'warning' },
};

/** The teacher's latest decision on a stage, with their feedback. */
export function TeacherWord({ review }: { review: ProjectReview | null }) {
  if (!review) return null;
  const d = DECISIONS[review.decision];
  return <Banner tone={d.tone} title={`${d.label} by ${review.reviewer || 'your teacher'}`} body={review.feedback || undefined} />;
}

const when = (at: string) => `${dayMonthYear(at)}, ${timeOfDay(at)}`;

interface StepProps {
  team: ProjectTeam;
  work: ProjectWorkApi;
  open: boolean;
}

export function Milestones({ brief, team, work, open }: StepProps & { brief: ProjectBrief }) {
  const rows = milestoneRows(brief, team);
  if (rows.length === 0) return null;
  return (
    <Block title="Milestones">
      {rows.map((r) => (
        <MilestoneItem key={r.milestone.id} team={team.id} row={r} work={work} editable={open && r.open} />
      ))}
    </Block>
  );
}

/** What went wrong with the last thing tried on a milestone; nothing once it went through. */
function milestoneError({ saveMilestone: save, sendMilestone: send }: ProjectWorkApi, milestone: number): string | undefined {
  const last = send.submittedAt > save.submittedAt ? send : save;
  return last.variables?.milestone === milestone ? last.error?.message : undefined;
}

function MilestoneItem({ team, row, work, editable }: { team: number; row: MilestoneRow; work: ProjectWorkApi; editable: boolean }) {
  const { milestone: m, work: done, feedback } = row;
  const [text, setText] = useKeptText(editable ? `project.${team}.step.${m.id}` : null, done?.evidence ?? '', work.saveMilestone.isPending || work.sendMilestone.isPending);
  const badge = done ? WORK_BADGES[done.status] : null;
  const evidence = MILESTONE_EVIDENCE_LABELS[m.evidence_kind];
  const input = { milestone: m.id, text: text.trim(), was: done?.evidence ?? '' };
  return (
    <View style={st.criterion}>
      <View style={st.badges}>
        <Type role="label" style={st.name}>
          {`${m.position}. ${m.title}`}
        </Type>
        {badge ? <Badge label={badge.label} tone={badge.tone} /> : <Badge label="Not started" tone="neutral" />}
      </View>
      {m.description ? <Type role="bodySecondary">{m.description}</Type> : null}
      <Type role="meta">{[evidence, m.due_on ? `Due ${dayMonthYear(m.due_on)}` : ''].filter(Boolean).join(' · ')}</Type>
      <TeacherWord review={feedback} />
      {editable ? (
        <>
          <Field label={evidence} hint="Describe photographs, sketches or recordings in words." value={text} onChangeText={setText} multiline maxLength={8000} />
          <ErrorText message={milestoneError(work, m.id)} />
          <View style={st.actions}>
            <Button label="Save" variant="secondary" icon="check" busyLabel="Saving…" disabled={!text.trim()} onPress={() => work.saveMilestone.mutateAsync(input)} />
            <Button label="Hand In" icon="send" busyLabel="Handing in…" disabled={!text.trim()} onPress={() => work.sendMilestone.mutateAsync(input)} />
          </View>
        </>
      ) : done?.evidence ? (
        <Type role="body">{done.evidence}</Type>
      ) : null}
      {done ? <Type role="meta">{`Saved by ${done.saved_by}, ${when(done.saved_at)}`}</Type> : null}
    </View>
  );
}

export function FinalReport({ team, work, editable }: { team: ProjectTeam; work: ProjectWorkApi; editable: boolean }) {
  const [text, setText] = useKeptText(editable ? `project.${team.id}.final` : null, team.final_report, work.saveFinal.isPending || work.sendFinal.isPending);
  const review = latestReview(team, 'final');
  if (!editable) {
    return (
      <Block title="Final report">
        {team.final_submitted_at ? <Type role="meta">{`Handed in ${when(team.final_submitted_at)}`}</Type> : null}
        <Type role="body">{team.final_report}</Type>
      </Block>
    );
  }
  const input = { text: text.trim(), was: team.final_report };
  const error = work.saveFinal.error?.message ?? work.sendFinal.error?.message;
  return (
    <Block title={review ? 'Improve the final report' : 'Final report'}>
      <TeacherWord review={review} />
      <Field label="Your findings" hint="What you found, how you know, and what you recommend." value={text} onChangeText={setText} multiline maxLength={20000} />
      <ErrorText message={error} />
      <View style={st.actions}>
        <Button label="Save Draft" variant="secondary" icon="check" busyLabel="Saving…" disabled={!text.trim()} onPress={() => work.saveFinal.mutateAsync(input)} />
        <Button label="Hand In Final Report" icon="send" busyLabel="Handing in…" disabled={!text.trim()} onPress={() => work.sendFinal.mutateAsync(input)} />
      </View>
    </Block>
  );
}

export function Journal({ team, work, open }: StepProps) {
  const writable = open && team.status !== 'final_submitted' && team.status !== 'completed';
  const [text, setText] = useKeptText(writable ? `project.${team.id}.journal` : null, '');
  if (!writable && team.journal.length === 0) return null;
  const add = async () => {
    await work.addJournal.mutateAsync(text.trim());
    setText('');
  };
  return (
    <Block title="Project journal">
      {team.journal.length === 0 ? <Type role="bodySecondary">Note what you did, what went wrong and what you decided, as you go.</Type> : null}
      {team.journal.map((j) => (
        <Answer key={j.id} label={`${j.author}, ${when(j.created_at)}`} text={j.body} />
      ))}
      {writable ? (
        <>
          <Field label="A new entry" value={text} onChangeText={setText} multiline maxLength={2000} />
          <ErrorText message={work.addJournal.error?.message} />
          <View style={st.actions}>
            <Button label="Add to Journal" variant="secondary" icon="plus" busyLabel="Adding…" disabled={!text.trim()} onPress={add} />
          </View>
        </>
      ) : null}
    </Block>
  );
}

interface ContributionProps {
  activity: ActivityDetail;
  attempt: ActivityAttempt;
  contribution: string;
  work: ProjectWorkApi;
}

/** What the learner did themselves, and where they think they are on each criterion; each member is assessed alone. */
/**
 * What the learner did themselves. A part still missing when the team hands in stays open until their teacher
 * assesses them; one that was handed in can only be read.
 */
export function Contribution({ activity: a, attempt, contribution, work }: ContributionProps) {
  const [text, setText] = useKeptText(`attempt.${attempt.id}.contribution`, contribution, work.saveContribution.isPending);
  const [views, setViews] = useState(attempt.self_assessment);
  const open = canChange(a, attempt);
  if (!open && (contribution || attempt.status !== 'submitted')) {
    return contribution ? (
      <Block title="Your contribution">
        <Type role="body">{contribution}</Type>
      </Block>
    ) : null;
  }
  return (
    <Block title="Your contribution">
      <Field label="What did you do yourself?" hint="Your teacher assesses each member on their own part." value={text} onChangeText={setText} multiline maxLength={4000} />
      {open ? <OwnView activity={a} views={views} onChange={setViews} /> : null}
      <ErrorText message={work.saveContribution.error?.message} />
      <View style={st.actions}>
        <Button label="Save" variant="secondary" icon="check" busyLabel="Saving…" onPress={() => work.saveContribution.mutateAsync({ contribution: text.trim(), self_assessment: views })} />
      </View>
    </Block>
  );
}
