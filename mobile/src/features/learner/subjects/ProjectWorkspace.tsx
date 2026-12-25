/**
 * A project as a learner carries it out, inside the subject's Project Work tab (docs/curriculum-cbc.md §9, part 5b,
 * spec §29). The brief comes first: the problem, the objectives, what the project delivers, the skills it builds,
 * the safety notes and the milestones, then the rubric. Below it is the learner's own work on it, ProjectWork. The
 * project sits in the address (?project=), so Back returns here.
 */
import { router } from 'expo-router';
import { View } from 'react-native';

import { Badge, Banner, Button, ErrorText, Loading, Type } from '@/components/ui';
import { MILESTONE_EVIDENCE_LABELS, PROJECT_TYPE_LABELS } from '@/features/teacher/activities/project-form';
import { dayMonthYear } from '@/lib/format/dates';

import { Block, Bullet, Rubric, st } from './ActivityWorkspace';
import { type ActivityDetail, mapleLabel } from './activity';
import { type ProjectBrief, type ProjectTeam, teamBadge } from './project';
import { useLearnerProject } from './project-api';
import { ProjectWork } from './ProjectWork';
import { Heading } from './SubjectParts';

interface ProjectWorkspaceProps {
  subjectKey: string;
  project: number;
}

export function ProjectWorkspace({ subjectKey, project }: ProjectWorkspaceProps) {
  const view = useLearnerProject(subjectKey, project);
  const back = <Button label="All projects" variant="tertiary" size="compact" onPress={() => router.setParams({ project: undefined })} />;
  if (view.isPending) return <Loading label="Loading the project" />;
  const brief = view.data?.activity.project;
  if (view.isError || !view.data || !brief) {
    return (
      <View style={st.stack}>
        <Heading icon="target" title="Project" action={back} />
        <ErrorText message={view.error?.message ?? 'Could not load this project.'} />
        <View style={st.row}>
          <Button label="Try again" variant="secondary" size="compact" onPress={() => void view.refetch()} />
        </View>
      </View>
    );
  }
  const { activity: a, team, attempt } = view.data;
  return (
    <View style={st.stack}>
      <Heading icon="target" title={a.title} action={back} />
      <Brief activity={a} brief={brief} team={team} />
      <Rubric activity={a} />
      <ProjectWork key={`${team?.id ?? 0}-${team?.status ?? ''}-${attempt?.status ?? ''}`} subjectKey={subjectKey} activity={a} brief={brief} team={team} attempt={attempt} defence={view.data.defence} me={view.data.learner_id} />
    </View>
  );
}

interface BriefProps {
  activity: ActivityDetail;
  brief: ProjectBrief;
  team: ProjectTeam | null;
}

/**
 * What the project asks: its driving question, framing, outcomes, problem, objectives, skills, what it delivers and its
 * milestones.
 */
function Brief({ activity: a, brief, team }: BriefProps) {
  const badge = teamBadge(team?.status ?? '');
  const weeks = brief.weeks ? `${brief.weeks} ${brief.weeks === 1 ? 'week' : 'weeks'}` : '';
  const facts = [a.subject_name, a.class_name, weeks, a.due_at ? `Due ${dayMonthYear(a.due_at)}` : '', a.origin === 'school' ? a.school_name : ''].filter(Boolean).join(' · ');
  return (
    <View style={st.stack}>
      <View style={st.band}>
        <View style={st.badges}>
          <Badge label={brief.grouping === 'group' ? 'Group project' : 'Project'} tone="info" />
          <Badge label={PROJECT_TYPE_LABELS[brief.type]} tone="neutral" />
          {a.origin === 'maple' ? <Badge label={mapleLabel(a, 'project')} tone={a.outcomes_verified ? 'accent' : 'neutral'} /> : null}
          {a.status === 'archived' ? <Badge label="Closed" tone="neutral" /> : null}
          {badge ? <Badge label={badge.label} tone={badge.tone} /> : null}
        </View>
        {brief.driving_question ? (
          <View style={st.stackTight}>
            <Type role="meta">Driving question</Type>
            <Type role="cardTitle">{brief.driving_question}</Type>
          </View>
        ) : null}
        {a.framing ? <Type role="body">{a.framing}</Type> : null}
        <Type role="meta">{facts}</Type>
      </View>
      {brief.safety ? <Banner tone="warning" title="Stay safe" body={brief.safety} /> : null}
      {a.outcomes.length > 0 ? (
        <Block title="Learning outcomes">
          {a.outcomes_verified ? null : (
            <View style={st.badges}>
              <Badge label="Awaiting verification" tone="warning" />
              <Type role="meta">Maple has not yet checked these against the NCDC syllabus.</Type>
            </View>
          )}
          {a.outcomes.map((o) => (
            <Bullet key={o.id} text={o.description} />
          ))}
        </Block>
      ) : null}
      <Block title="The problem">
        <Type role="body">{a.scenario}</Type>
        {a.supporting_info ? <Type role="bodySecondary">{a.supporting_info}</Type> : null}
      </Block>
      {brief.objectives.length > 0 ? (
        <Block title="Objectives">
          {brief.objectives.map((o, i) => (
            <Bullet key={i} text={o} />
          ))}
        </Block>
      ) : null}
      {a.elements.length > 0 ? (
        <Block title="Skills and issues it builds">
          <View style={st.badges}>
            {a.elements.map((e) => (
              <Badge key={e.id} label={e.name} tone="neutral" />
            ))}
          </View>
        </Block>
      ) : null}
      <Block title="What the project delivers">
        {a.expected_output ? <Type role="body">{a.expected_output}</Type> : null}
        {a.materials ? <Type role="meta">{`You may use: ${a.materials}`}</Type> : null}
      </Block>
      {brief.milestones.length > 0 ? (
        <Block title="Milestones">
          {brief.milestones.map((m) => (
            <View key={m.id} style={st.step}>
              <View style={st.stepNumber}>
                <Type role="label" tone="onDark">
                  {String(m.position)}
                </Type>
              </View>
              <View style={[st.grow, st.stackTight]}>
                <Type role="label">{m.title}</Type>
                {m.description ? <Type role="bodySecondary">{m.description}</Type> : null}
                <Type role="meta">{[MILESTONE_EVIDENCE_LABELS[m.evidence_kind], m.due_on ? `Due ${dayMonthYear(m.due_on)}` : ''].filter(Boolean).join(' · ')}</Type>
              </View>
            </View>
          ))}
        </Block>
      ) : null}
    </View>
  );
}
