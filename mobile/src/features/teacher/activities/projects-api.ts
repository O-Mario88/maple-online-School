/**
 * Project teams a teacher reviews, and the groups they form (/api/v1/activities/projects/… and
 * /api/v1/activities/{id}/groups/, docs/curriculum-cbc.md §9, part 5b). A review or an assessment refreshes the team,
 * what waits in Marking and the teacher's projects; forming a group refreshes the project's groups.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

import type { AssessmentInput } from './assessment';

type ApiError = components['schemas']['Error'] | undefined;
export type WaitingTeam = components['schemas']['WaitingProjectTeam'];
export type StaffTeam = components['schemas']['StaffProjectTeam'];
export type ReviewInput = components['schemas']['ProjectReviewInput'];
export type ProjectGroups = components['schemas']['ProjectGroups'];
export type GroupInput = components['schemas']['ProjectGroupInput'];

const ACTIVITIES = ['teacher', 'activities'] as const;
const KEY = [...ACTIVITIES, 'projects'] as const;
const WAITING = [...KEY, 'waiting'] as const;
const teamKey = (id: number | null) => [...KEY, 'team', id] as const;
const groupsKey = (activity: number | null) => [...KEY, 'groups', activity] as const;

function fail(error: ApiError, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

/** Teams with something waiting for the signed-in teacher, oldest first. */
export function useWaitingTeams() {
  return useQuery({
    queryKey: WAITING,
    queryFn: async (): Promise<WaitingTeam[]> => {
      const { data, error } = await api.GET('/api/v1/activities/projects/');
      if (error || !data) fail(error, 'Could not load the projects waiting for you.');
      return data.results;
    },
  });
}

export function useStaffTeam(id: number | null) {
  return useQuery({
    queryKey: teamKey(id),
    enabled: id !== null,
    queryFn: async (): Promise<StaffTeam> => {
      const { data, error } = await api.GET('/api/v1/activities/projects/{team}/', { params: { path: { team: id ?? 0 } } });
      if (error || !data) fail(error, 'Could not load this team.');
      return data;
    },
  });
}

/** Approving or returning a proposal, accepting a milestone or asking for more, and returning a final report. */
export function useTeamReview(team: number) {
  const client = useQueryClient();
  const settle = (t: StaffTeam) => {
    client.setQueryData(teamKey(team), t);
    return Promise.all([client.invalidateQueries({ queryKey: WAITING }), client.invalidateQueries({ queryKey: [...ACTIVITIES, 'list'] })]);
  };
  const path = { team };
  const proposal = useMutation({
    mutationFn: async (body: ReviewInput): Promise<StaffTeam> => {
      const { data, error } = await api.POST('/api/v1/activities/projects/{team}/proposal/', { params: { path }, body });
      if (error || !data) fail(error, 'Could not save your decision on the proposal.');
      return data;
    },
    onSuccess: settle,
  });
  const milestone = useMutation({
    mutationFn: async ({ id, body }: { id: number; body: ReviewInput }): Promise<StaffTeam> => {
      const { data, error } = await api.POST('/api/v1/activities/projects/{team}/milestones/{milestone}/', { params: { path: { team, milestone: id } }, body });
      if (error || !data) fail(error, 'Could not save your review of the milestone.');
      return data;
    },
    onSuccess: settle,
  });
  const giveBack = useMutation({
    mutationFn: async (feedback: string): Promise<StaffTeam> => {
      const { data, error } = await api.POST('/api/v1/activities/projects/{team}/return/', { params: { path }, body: { feedback } });
      if (error || !data) fail(error, 'Could not return the final report.');
      return data;
    },
    onSuccess: settle,
  });
  return { proposal, milestone, giveBack };
}

/** Keeping what a member said when they defended the project aloud, or why they gave no defence. */
export function useHearDefence(team: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ learner, text, given }: { learner: number; text: string; given: boolean }): Promise<StaffTeam> => {
      const { data, error } = await api.POST('/api/v1/activities/projects/{team}/members/{learner}/defence/', { params: { path: { team, learner } }, body: { text, given } });
      if (error || !data) fail(error, 'Could not keep the defence.');
      return data;
    },
    onSuccess: (t) => client.setQueryData(teamKey(team), t),
  });
}

/** Assessing one member of a team against the project's rubric. */
export function useAssessMember(team: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ attempt, body }: { attempt: number; body: AssessmentInput }) => {
      const { data, error } = await api.POST('/api/v1/activities/attempts/{id}/assessment/', { params: { path: { id: attempt } }, body });
      if (error || !data) fail(error, 'Could not save the assessment.');
      return data;
    },
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: teamKey(team) }),
        client.invalidateQueries({ queryKey: WAITING }),
        client.invalidateQueries({ queryKey: [...ACTIVITIES, 'list'] }),
      ]),
  });
}

/** A published group project's groups and the learners who may join them. */
export function useProjectGroups(activity: number | null) {
  return useQuery({
    queryKey: groupsKey(activity),
    enabled: activity !== null,
    queryFn: async (): Promise<ProjectGroups> => {
      const { data, error } = await api.GET('/api/v1/activities/{id}/groups/', { params: { path: { id: activity ?? 0 } } });
      if (error || !data) fail(error, 'Could not load the groups.');
      return data;
    },
  });
}

/** Forming a group, and renaming one or changing its members. */
export function useGroupWriting(activity: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ team, body }: { team: number | null; body: GroupInput }): Promise<ProjectGroups> => {
      const { data, error } =
        team === null
          ? await api.POST('/api/v1/activities/{id}/groups/', { params: { path: { id: activity } }, body })
          : await api.PUT('/api/v1/activities/{id}/groups/{team}/', { params: { path: { id: activity, team } }, body });
      if (error || !data) fail(error, 'Could not save the group.');
      return data;
    },
    onSuccess: (groups) => client.setQueryData(groupsKey(activity), groups),
  });
}
