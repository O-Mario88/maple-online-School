/**
 * A project in plain words (docs/curriculum-cbc.md §9, part 5b): where a team is, a project summed up in a line, the
 * project in the address (?project=), each milestone beside the team's work and the latest feedback on it, what the
 * learner does next, and what waits for a teacher. Learners and teachers read the same words.
 */
import type { BadgeTone } from '@/components/ui';
import { PROJECT_TYPE_LABELS } from '@/features/teacher/activities/project-form';
import type { components } from '@/lib/api/schema';
import { shortDate } from '@/lib/format/dates';

import { mapleLabel } from './activity';

export type ProjectSummary = components['schemas']['LearnerProjectSummary'];
export type LearnerProjectItem = components['schemas']['LearnerProject'];
export type ProjectView = components['schemas']['LearnerProjectView'];
export type ProjectBrief = components['schemas']['ProjectBrief'];
export type ProjectTeam = components['schemas']['ProjectTeam'];
export type ProjectMilestone = components['schemas']['ProjectMilestone'];
export type MilestoneWork = ProjectTeam['work'][number];
export type ProjectReview = components['schemas']['ProjectReview'];
export type TeamStatus = ProjectTeam['status'];

interface Badge {
  label: string;
  tone: BadgeTone;
}

const TEAM_BADGES: Readonly<Record<ProjectSummary['team_status'], Badge | null>> = {
  '': null,
  planning: { label: 'Planning', tone: 'info' },
  proposal_submitted: { label: 'Proposal sent', tone: 'accent' },
  active: { label: 'In progress', tone: 'info' },
  final_submitted: { label: 'Final report handed in', tone: 'accent' },
  completed: { label: 'Assessed', tone: 'good' },
};

export const WORK_BADGES: Readonly<Record<MilestoneWork['status'], Badge>> = {
  in_progress: { label: 'Saved', tone: 'neutral' },
  submitted: { label: 'Handed in', tone: 'accent' },
  accepted: { label: 'Accepted', tone: 'good' },
  needs_work: { label: 'More needed', tone: 'warning' },
};

/** Where a team is on its project; nothing before the learner has a team. */
export function teamBadge(status: ProjectSummary['team_status']): Badge | null {
  return TEAM_BADGES[status];
}

/** "Agricultural · Group project · 4 weeks · 1 of 2 milestones handed in · Due Sat 12 Dec". */
export function projectLine(p: ProjectSummary, now: Date = new Date()): string {
  return [
    PROJECT_TYPE_LABELS[p.type],
    p.grouping === 'group' ? 'Group project' : 'Individual',
    p.weeks ? `${p.weeks} ${p.weeks === 1 ? 'week' : 'weeks'}` : '',
    p.team_status ? `${p.handed_in} of ${p.milestones} milestones handed in` : '',
    p.due_at ? `Due ${shortDate(p.due_at, now)}` : '',
    mapleLabel(p, 'project'),
    p.status === 'archived' ? 'Closed' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The project in the address, when it is one of the list's. */
export function parseProject(param: string | string[] | undefined, projects: readonly Pick<ProjectSummary, 'id'>[]): number | null {
  if (typeof param !== 'string' || !/^\d{1,18}$/.test(param)) return null;
  const id = Number(param);
  return projects.some((p) => p.id === id) ? id : null;
}

/** The latest review of a stage (and milestone); the team's list runs oldest first. */
export function latestReview(team: Pick<ProjectTeam, 'reviews'>, stage: ProjectReview['stage'], milestone: number | null = null): ProjectReview | null {
  const found = team.reviews.filter((r) => r.stage === stage && r.milestone_id === milestone);
  return found.length > 0 ? found[found.length - 1] : null;
}

export interface MilestoneRow {
  milestone: ProjectMilestone;
  work: MilestoneWork | null;
  feedback: ProjectReview | null;
  /** Whether the team may still change its work on it. */
  open: boolean;
}

const HANDED_IN: ReadonlySet<MilestoneWork['status']> = new Set(['submitted', 'accepted']);

/** Each milestone with the team's work and the latest feedback on it. */
export function milestoneRows(brief: Pick<ProjectBrief, 'milestones'>, team: ProjectTeam): MilestoneRow[] {
  return brief.milestones.map((milestone) => {
    const work = team.work.find((w) => w.milestone_id === milestone.id) ?? null;
    return {
      milestone,
      work,
      feedback: latestReview(team, 'milestone', milestone.id),
      open: team.status === 'active' && (work === null || !HANDED_IN.has(work.status)),
    };
  });
}

/** Whether every milestone is handed in, so the final report may be. */
export function readyForFinal(brief: Pick<ProjectBrief, 'milestones'>, team: ProjectTeam): boolean {
  return brief.milestones.every((m) => team.work.some((w) => w.milestone_id === m.id && HANDED_IN.has(w.status)));
}

export type ProjectStep = 'start' | 'wait_for_group' | 'proposal' | 'proposal_sent' | 'milestones' | 'final' | 'final_sent' | 'done';

/** What the learner does next on a project. */
export function projectStep(brief: ProjectBrief, team: ProjectTeam | null): ProjectStep {
  if (team === null) return brief.grouping === 'group' ? 'wait_for_group' : 'start';
  switch (team.status) {
    case 'planning':
      return 'proposal';
    case 'proposal_submitted':
      return 'proposal_sent';
    case 'active':
      return readyForFinal(brief, team) ? 'final' : 'milestones';
    case 'final_submitted':
      return 'final_sent';
    case 'completed':
      return 'done';
  }
}

/** What waits for a teacher on a team: its proposal, milestones handed in until anyone is assessed, and its final report. */
export function teacherTasks(team: ProjectTeam): { proposal: boolean; milestones: number[]; final: boolean } {
  const assessed = team.status === 'completed' || team.members.some((m) => m.attempt_status === 'assessed');
  return {
    proposal: team.status === 'proposal_submitted',
    milestones: assessed ? [] : team.work.filter((w) => w.status === 'submitted').map((w) => w.milestone_id),
    final: team.status === 'final_submitted',
  };
}
