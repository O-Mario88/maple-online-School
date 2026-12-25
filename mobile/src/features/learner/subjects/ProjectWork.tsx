/**
 * A learner's own work on a project (docs/curriculum-cbc.md §9, part 5b, spec §29), below its brief. What to do next
 * leads; then, step by step, the team, the proposal (sent for a teacher's approval, or straight into the work when
 * nobody reviews the team), the milestones, the final report, the learner's own defence of it when the project asks for one, the project journal and the learner's own
 * contribution with their view of each criterion. Once a teacher assesses them, their feedback and levels sit
 * beside it and the learner reflects. Whatever a step no longer allows changing stays to read.
 */
import { View } from 'react-native';

import { Banner, Button, ErrorText, Field, Type } from '@/components/ui';
import { useKeptBoxes } from '@/lib/work/kept-words';

import { Answer, Block, Feedback, Reflection, st } from './ActivityWorkspace';
import type { ActivityAttempt, ActivityDetail } from './activity';
import { type ProjectBrief, type ProjectStep, type ProjectTeam, latestReview, projectStep } from './project';
import { useProjectWork } from './project-api';
import { Defence, type ProjectDefence } from './ProjectDefence';
import { Contribution, FinalReport, Journal, Milestones, type ProjectWorkApi, TeacherWord } from './ProjectSteps';

type BannerTone = 'info' | 'good' | 'warning';

interface ProjectWorkProps {
  subjectKey: string;
  activity: ActivityDetail;
  brief: ProjectBrief;
  team: ProjectTeam | null;
  attempt: ActivityAttempt | null;
  /** The learner's defence of the final report as last handed in. */
  defence: ProjectDefence | null;
  /** The learner reading it, to find them among the team's members. */
  me: number;
}

export function ProjectWork({ subjectKey, activity: a, brief, team, attempt, defence, me }: ProjectWorkProps) {
  const work = useProjectWork(subjectKey, a.id);
  const open = a.status === 'published';
  const step = projectStep(brief, team);
  if (!team) {
    return (
      <View style={st.stack}>
        <NextStep step={step} open={open} reviewed />
        {open && step === 'start' ? (
          <View style={st.stackTight}>
            <ErrorText message={work.start.error?.message} />
            <View style={st.row}>
              <Button label="Start Project" icon="arrowRight" busyLabel="Starting…" onPress={() => work.start.mutateAsync()} />
            </View>
          </View>
        ) : null}
      </View>
    );
  }
  const member = team.members.find((m) => m.learner_id === me) ?? null;
  const owesDefence = brief.defence_question !== '' && step === 'final_sent' && attempt?.status === 'submitted' && (defence === null || defence.mode === 'not_given');
  const reportShown = step === 'final' || step === 'final_sent' || step === 'done' || team.final_report !== '';
  return (
    <View style={st.stack}>
      <NextStep step={step} open={open} reviewed={team.reviewed} owesDefence={owesDefence} />
      {brief.grouping === 'group' ? <Members team={team} me={me} /> : null}
      {brief.proposal_required ? <Proposal team={team} work={work} open={open} /> : null}
      {step === 'proposal' || step === 'proposal_sent' ? null : <Milestones brief={brief} team={team} work={work} open={open} />}
      {reportShown ? <FinalReport team={team} work={work} editable={open && step === 'final'} /> : null}
      {brief.defence_question || defence ? <Defence team={team.id} question={brief.defence_question} defence={defence} open={open && owesDefence} reviewed={team.reviewed} work={work} /> : null}
      <Journal team={team} work={work} open={open} />
      {attempt ? <Contribution activity={a} attempt={attempt} contribution={member?.contribution ?? ''} work={work} /> : null}
      {attempt ? <Feedback activity={a} attempt={attempt} /> : null}
      {attempt?.assessment ? <Reflection attempt={attempt} prompt={brief.reflection_prompt} save={(text) => work.reflect.mutateAsync(text)} error={work.reflect.error?.message ?? null} /> : null}
    </View>
  );
}

const NEXT: Readonly<Record<ProjectStep, { tone: BannerTone; title: string; body: string }>> = {
  start: { tone: 'info', title: 'Start the project', body: 'Read the brief and the rubric, then start. Your proposal, milestones and journal open here.' },
  wait_for_group: { tone: 'info', title: 'Your teacher forms the groups', body: 'This is a group project. Once your teacher puts you in a group, your group’s work opens here.' },
  proposal: { tone: 'info', title: 'Write your proposal', body: 'Say what you will find out, how, and what you need. Your teacher approves it before the work begins.' },
  proposal_sent: { tone: 'info', title: 'Proposal sent', body: 'Your teacher reads it and approves it or returns it with feedback.' },
  milestones: { tone: 'info', title: 'Work through the milestones', body: 'Save as you go and hand each one in. Your teacher accepts it or asks for more.' },
  final: { tone: 'info', title: 'Write the final report', body: 'Every milestone is handed in. Bring your findings together and hand in the final report.' },
  final_sent: { tone: 'info', title: 'Final report handed in', body: 'Your teacher assesses each member on their own against the rubric.' },
  done: { tone: 'good', title: 'Assessed', body: 'Read your teacher’s feedback, then reflect on what you learnt.' },
};

function NextStep({ step, open, reviewed, owesDefence = false }: { step: ProjectStep; open: boolean; reviewed: boolean; owesDefence?: boolean }) {
  if (!open && step !== 'done') return <Banner tone="warning" title="This project is closed" body="Your work stays here to read." />;
  if (owesDefence) return <Banner tone="info" title="Give your final defence" body={reviewed ? 'The final report is handed in. Answer the defence question yourself; your teacher then assesses you.' : 'The final report is handed in. Answer the defence question yourself.'} />;
  const next = NEXT[step];
  const body = step === 'proposal' && !reviewed ? 'Say what you will find out, how, and what you need. Sending it starts the work.' : next.body;
  return <Banner tone={next.tone} title={next.title} body={body} />;
}

function Members({ team, me }: { team: ProjectTeam; me: number }) {
  return (
    <Block title={team.name ? `Your group: ${team.name}` : 'Your group'}>
      {team.members.map((m) => (
        <Answer key={m.learner_id} label={m.learner_id === me ? `${m.name} (you)` : m.name} text={m.responsibility ? `Responsible for: ${m.responsibility}` : 'No responsibility set yet.'} />
      ))}
    </Block>
  );
}

function Proposal({ team, work, open }: { team: ProjectTeam; work: ProjectWorkApi; open: boolean }) {
  const p = team.proposal;
  const editable = open && team.status === 'planning';
  const saved = { title: p.title, aim: p.aim, method: p.method, resources: p.resources };
  const [draft, setDraft] = useKeptBoxes(editable ? `project.${team.id}.proposal` : null, saved, work.saveProposal.isPending || work.sendProposal.isPending);
  const review = latestReview(team, 'proposal');
  const input = { title: draft.title.trim(), aim: draft.aim.trim(), method: draft.method.trim(), resources: draft.resources.trim(), was: saved };
  if (!editable) {
    return (
      <Block title="Your proposal">
        <TeacherWord review={review} />
        {p.title ? <Answer label="Title" text={p.title} /> : null}
        {p.aim ? <Answer label="Aim" text={p.aim} /> : null}
        {p.method ? <Answer label="Method" text={p.method} /> : null}
        {p.resources ? <Answer label="Resources" text={p.resources} /> : null}
      </Block>
    );
  }
  const error = work.saveProposal.error?.message ?? work.sendProposal.error?.message;
  return (
    <Block title={review?.decision === 'returned' ? 'Improve your proposal' : 'Your proposal'}>
      <TeacherWord review={review} />
      <Field label="Title" value={draft.title} onChangeText={(title) => setDraft({ ...draft, title })} maxLength={200} />
      <Field label="Aim" hint="What you want to find out or make." value={draft.aim} onChangeText={(aim) => setDraft({ ...draft, aim })} multiline maxLength={2000} />
      <Field label="Method" hint="How you will do it, step by step." value={draft.method} onChangeText={(method) => setDraft({ ...draft, method })} multiline maxLength={4000} />
      <Field label="Resources" hint="What and whom you need." value={draft.resources} onChangeText={(resources) => setDraft({ ...draft, resources })} multiline maxLength={2000} />
      <ErrorText message={error} />
      <View style={st.actions}>
        <Button label="Save Draft" variant="secondary" icon="check" busyLabel="Saving…" onPress={() => work.saveProposal.mutateAsync(input)} />
        <Button label={team.reviewed ? 'Send for Approval' : 'Start the Work'} icon="send" busyLabel="Sending…" onPress={() => work.sendProposal.mutateAsync(input)} />
      </View>
      {team.members.length > 1 ? <Type role="meta">Your group shares one proposal; anyone in it can change or send it.</Type> : null}
    </Block>
  );
}
