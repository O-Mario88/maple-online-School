/**
 * A learner's projects (docs/curriculum-cbc.md §9, part 5b): every project across their subjects
 * (GET /api/v1/learner/projects/), one project with their team and own work (…/subjects/{key}/projects/{activity}/),
 * and what they do on it: start it, write and send the proposal, save and hand in milestones, keep the journal,
 * describe their own contribution, write and hand in the final report, defend it, and reflect. Each change answers with the
 * project as it now stands, which replaces the cached read; the subject's and the learner's lists are refetched.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { ChangedElsewhereError, saveRefused } from '@/lib/work/changed-elsewhere';

import type { LearnerProjectItem, ProjectView } from './project';

type ProposalInput = components['schemas']['ProjectProposalInput'];
type SelfAssessment = Record<string, components['schemas']['ActivityLevel']>;

const STALE_MS = 60_000;
const LIST = ['learner', 'projects'] as const;
const viewKey = (key: string, project: number) => ['learner', 'subjects', key, 'projects', project] as const;

const problem = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

/** Every project of the learner's subjects. */
export function useLearnerProjects(enabled = true) {
  return useQuery({
    queryKey: LIST,
    enabled,
    queryFn: async (): Promise<LearnerProjectItem[]> => {
      const { data, error } = await api.GET('/api/v1/learner/projects/');
      if (error || !data) throw new Error(problem(error, 'Could not load your projects.'));
      return data.results;
    },
    staleTime: STALE_MS,
  });
}

export function useLearnerProject(key: string, project: number, enabled = true) {
  return useQuery({
    enabled,
    queryKey: viewKey(key, project),
    queryFn: async (): Promise<ProjectView> => {
      const { data, error } = await api.GET('/api/v1/learner/subjects/{key}/projects/{activity}/', { params: { path: { key, activity: project } } });
      if (error || !data) throw new Error(problem(error, 'Could not load this project.'));
      return data;
    },
  });
}

type Answer = { data?: ProjectView; error?: unknown };

/** A teammate's words, or the learner's own from another device. */
const ALSO_CHANGED = 'This was also changed on another device. The words from both are here now. Check them, then save again.';

function whatWentWrong(error: unknown, fallback: string): Error {
  const refused = saveRefused(error, fallback);
  return refused instanceof ChangedElsewhereError ? new ChangedElsewhereError(ALSO_CHANGED) : refused;
}

/** One change to the learner's work on a project, whose answer replaces the cached project. */
function useProjectChange<T>(key: string, project: number, send: (input: T) => Promise<Answer>, fallback: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: T): Promise<ProjectView> => {
      const { data, error } = await send(input);
      if (error || !data) throw whatWentWrong(error, fallback);
      return data;
    },
    // The page joins a teammate's words with the learner's as they arrive. They are not waited for: until this save is
    // over, the page takes what arrives for its own.
    onError: (error) => {
      if (error instanceof ChangedElsewhereError) void client.invalidateQueries({ queryKey: viewKey(key, project) });
    },
    onSuccess: (view: ProjectView) => {
      client.setQueryData(viewKey(key, project), view);
      return Promise.all([client.invalidateQueries({ queryKey: ['learner', 'subjects', key], exact: true }), client.invalidateQueries({ queryKey: LIST }), client.invalidateQueries({ queryKey: ['learner', 'work'] })]);
    },
  });
}

/** What the learner writes for the team, and what the page last read there. */
type TeamText = { text: string; was: string };
type MilestoneText = TeamText & { milestone: number };
const BASE = '/api/v1/learner/subjects/{key}/projects/{activity}/' as const;

/** The learner's work on a project. */
export function useProjectWork(key: string, project: number) {
  const path = { key, activity: project };
  const at = (milestone: number) => ({ ...path, milestone });
  const start = useProjectChange<void>(key, project, () => api.POST(`${BASE}start/`, { params: { path } }), 'Could not start the project.');
  const saveProposal = useProjectChange<ProposalInput>(key, project, (body) => api.PUT(`${BASE}proposal/`, { params: { path }, body }), 'Could not save the proposal.');
  const sendProposal = useProjectChange<ProposalInput>(key, project, (body) => api.POST(`${BASE}proposal/submit/`, { params: { path }, body }), 'Could not send the proposal.');
  const saveMilestone = useProjectChange<MilestoneText>(
    key,
    project,
    ({ milestone, ...body }) => api.PUT(`${BASE}milestones/{milestone}/`, { params: { path: at(milestone) }, body }),
    'Could not save the milestone.',
  );
  const sendMilestone = useProjectChange<MilestoneText>(
    key,
    project,
    ({ milestone, ...body }) => api.POST(`${BASE}milestones/{milestone}/submit/`, { params: { path: at(milestone) }, body }),
    'Could not hand in the milestone.',
  );
  const addJournal = useProjectChange<string>(key, project, (text) => api.POST(`${BASE}journal/`, { params: { path }, body: { text } }), 'Could not add to the journal.');
  const saveContribution = useProjectChange<{ contribution: string; self_assessment: SelfAssessment }>(
    key,
    project,
    (body) => api.PUT(`${BASE}contribution/`, { params: { path }, body }),
    'Could not save your contribution.',
  );
  const saveFinal = useProjectChange<TeamText>(key, project, (body) => api.PUT(`${BASE}final/`, { params: { path }, body }), 'Could not save the final report.');
  const sendFinal = useProjectChange<TeamText>(key, project, (body) => api.POST(`${BASE}final/submit/`, { params: { path }, body }), 'Could not hand in the final report.');
  const defend = useProjectChange<string>(key, project, (text) => api.POST(`${BASE}defence/`, { params: { path }, body: { text } }), 'Could not hand in your defence.');
  const reflect = useProjectChange<string>(key, project, (text) => api.PUT(`${BASE}reflection/`, { params: { path }, body: { text } }), 'Could not save your reflection.');
  return { start, saveProposal, sendProposal, saveMilestone, sendMilestone, addJournal, saveContribution, saveFinal, sendFinal, defend, reflect };
}
