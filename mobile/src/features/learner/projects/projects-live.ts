/**
 * The projects set in a learner's subjects (GET /api/v1/learner/projects/) in the shape the Projects page draws. They
 * are done on the subject's own page, so here they show where they stand and open there.
 */
import type { Href } from 'expo-router';

import { shortDate } from '@/lib/format/dates';
import { shelfLevel } from '@/lib/library/hub-from-api';

import type { LearnerProjectItem, ProjectView } from '../subjects/project';
import type { Project, TaskState } from './useProjects';

type Skill = Project['skills'][number];

/** The framework's codes for the generic skills, as the page names them. */
const SKILLS: Readonly<Record<string, Skill>> = {
  'critical-thinking': 'critical',
  creativity: 'creativity',
  communication: 'communication',
  cooperation: 'cooperation',
  'mathematics-ict': 'computation',
};
const FINAL_REPORT = 'Hand in the final report';
const NO_OBJECTIVES = { knowledge: '', skills: '', values: '' };

function statusOf(p: LearnerProjectItem, now: Date): Project['status'] {
  if (p.team_status === 'completed') return 'completed';
  if (p.team_status === 'final_submitted') return 'in_progress';
  if (p.due_at && new Date(p.due_at) < now) return 'attention';
  return p.team_status ? 'in_progress' : 'upcoming';
}

function dateOf(p: LearnerProjectItem, now: Date): string {
  if (p.team_status === 'completed') return 'Marked by your teacher';
  if (p.team_status === 'final_submitted') return 'Handed in. Your teacher marks it next.';
  if (p.due_at) return `Due ${shortDate(p.due_at, now)}`;
  return p.weeks ? `About ${p.weeks} ${p.weeks === 1 ? 'week' : 'weeks'}` : 'No due date';
}

/** What is handed in out of all there is to hand in: every milestone, then the final report. */
function progressOf(p: LearnerProjectItem): number {
  const final = p.team_status === 'final_submitted' || p.team_status === 'completed' ? 1 : 0;
  return final ? 1 : Math.min(p.handed_in, p.milestones) / (p.milestones + 1);
}

/** Begun first, then what a school set, then Maple's own. */
const rank = (p: LearnerProjectItem): number => (p.team_status ? 0 : p.origin === 'school' ? 1 : 2);

/**
 * The learner's projects from their subjects. Beside a board of their own (onBoard) come the ones a school set and the
 * ones begun; Maple's other projects stay on the subject pages.
 */
export function setProjects(items: readonly LearnerProjectItem[], onBoard: number, now: Date = new Date()): Project[] {
  return items
    .filter((p) => onBoard === 0 || p.origin === 'school' || p.team_status !== '')
    .sort((a, b) => rank(a) - rank(b))
    .map((p) => ({
      id: `${p.subject_key}-${p.id}`,
      title: p.title,
      subject: p.subject_name,
      level: shelfLevel(p.level_name),
      status: statusOf(p, now),
      date: dateOf(p, now),
      progress: progressOf(p),
      card: `${p.grouping === 'group' ? 'Group project' : 'Individual project'} with ${p.milestones} ${p.milestones === 1 ? 'milestone' : 'milestones'} and a final report.`,
      description: '',
      objectives: NO_OBJECTIVES,
      skills: [],
      tasks: [],
      instructions: [],
      work: { key: p.subject_key, project: p.id },
    })) as unknown as Project[];
}

/** Where the project's work is done: its place on the subject's page. */
export function workHref(work: NonNullable<Project['work']>): Href {
  return { pathname: '/learn/subjects/[key]', params: { key: work.key, tab: 'projects', project: String(work.project) } };
}

/** The project with what its own page holds, once it has been read. */
export function withFull(p: Project, view: ProjectView | undefined): Project {
  const brief = view?.activity.project;
  if (!view || !brief) return p;
  const { activity, team } = view;
  const stateOf = (milestone: number): TaskState => {
    const work = team?.work.find((w) => w.milestone_id === milestone);
    if (!work) return 'todo';
    return work.status === 'submitted' || work.status === 'accepted' ? 'done' : 'doing';
  };
  const final: TaskState = team?.status === 'final_submitted' || team?.status === 'completed' ? 'done' : 'todo';
  return {
    ...p,
    description: [activity.scenario, activity.supporting_info].filter(Boolean).join(' '),
    outcomes: activity.outcomes.map((o) => o.description),
    skills: activity.elements.flatMap((e) => (e.kind === 'generic_skill' && SKILLS[e.code] ? [SKILLS[e.code]] : [])),
    tasks: [...brief.milestones.map((m) => ({ title: m.title, state: stateOf(m.id) })), { title: FINAL_REPORT, state: final }],
    instructions: [brief.driving_question, ...brief.objectives, activity.expected_output].filter(Boolean),
    criteria: (activity.rubric?.criteria ?? []).map((c) => ({ name: c.name, evidence: c.evidence })),
    materials: activity.materials,
  };
}
