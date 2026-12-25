/** The API's projects and subjects in the shapes the Assignments page draws. */
import type { Href } from 'expo-router';

import type { components } from '@/lib/api/schema';

import { type ApiLearnerProjectsResponse, learnerAssetSource } from '../records-api';
import { teamBadge } from '../subjects/project';
import type { SubjectPractice } from './hub-data';
import type { ProjectCard } from './HubParts';

type Board = ApiLearnerProjectsResponse['projects'];
type SubjectProject = components['schemas']['LearnerProject'];
type LibrarySubject = components['schemas']['LearnerSubject'];

/** The projects on the learner's own board. One with no team or milestones recorded says so by leaving them out. */
export function boardProjects(projects: Board): ProjectCard[] {
  return projects.map((p) => {
    const ticked = p.tasks.filter((t) => t.state === 'done').length;
    return {
      id: p.id,
      title: p.title,
      team: p.team || null,
      done: p.milestones_total ? (p.milestones_done ?? 0) : ticked,
      total: p.milestones_total || p.tasks.length,
      photo: learnerAssetSource(p.thumb),
      href: { pathname: '/learn/projects', params: { project: p.id } } as Href,
    };
  });
}

/** The projects set in the learner's subjects, for a learner with none on their board. */
export function subjectProjects(projects: readonly SubjectProject[]): ProjectCard[] {
  return projects.map((p) => ({
    id: `${p.subject_key}-${p.id}`,
    title: p.title,
    team: teamBadge(p.team_status)?.label ?? null,
    done: p.handed_in,
    total: p.milestones,
    photo: null,
    href: { pathname: '/learn/subjects/[key]', params: { key: p.subject_key, tab: 'projects', project: String(p.id) } },
  }));
}

export function libraryPractice(subjects: readonly LibrarySubject[]): SubjectPractice[] {
  return subjects.map((s) => ({
    key: s.key,
    name: s.name,
    level: s.level.name,
    topics: s.topics,
    topic: s.latest_topic,
    activities: s.activities,
    exercises: s.exercises,
  }));
}
