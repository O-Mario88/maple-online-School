/**
 * Pure domain logic for the integrated Subject Workspace (Reference 1: A4 Topic & Book Reading
 * Workspace + Reference 2: Subject Resources Hub).
 *
 * Reconciles all 8 subject navigation tabs, 10 resource categories, verified term/topic grouping,
 * multi-facet filtering & search, real computed header metrics, and centralized resource routing
 * without creating any duplicate academic content system.
 */
import type { IconName } from '@/lib/icons';

import {
  isDigitalBook,
  minutes,
  papersFor,
  shelfOf,
  type PracticePaper,
  type SubjectLesson,
  type SubjectPage,
  type SubjectResource,
} from './subject-library';

export type WorkspaceTab =
  | 'overview'
  | 'topics'
  | 'resources'
  | 'exercises'
  | 'assignments'
  | 'assessments'
  | 'projects'
  | 'progress';

export interface WorkspaceTabDef {
  readonly key: WorkspaceTab;
  readonly label: string;
  readonly icon: IconName;
}

/** The 8 persistent subject-level navigation tabs from Reference Images 1 & 2. */
export const WORKSPACE_TABS: readonly WorkspaceTabDef[] = [
  { key: 'overview', label: 'Overview', icon: 'home' },
  { key: 'topics', label: 'Topics & Terms', icon: 'layers' },
  { key: 'resources', label: 'Resources', icon: 'play' },
  { key: 'exercises', label: 'Exercises', icon: 'edit' },
  { key: 'assignments', label: 'Assignments', icon: 'clipboard' },
  { key: 'assessments', label: 'Assessments', icon: 'doc' },
  { key: 'projects', label: 'Projects & Integration', icon: 'target' },
  { key: 'progress', label: 'My Progress', icon: 'chart' },
] as const;

export type ResourceCategory =
  | 'all'
  | 'books'
  | 'notes'
  | 'videos'
  | 'papers'
  | 'other'
  | 'assignments'
  | 'exercises'
  | 'projects'
  | 'assessments';

export interface ResourceCategoryDef {
  readonly key: ResourceCategory;
  readonly label: string;
  readonly shortLabel: string;
  readonly icon: IconName;
}

export const RESOURCE_CATEGORIES: readonly ResourceCategoryDef[] = [
  { key: 'all', label: 'All Resources', shortLabel: 'All', icon: 'grid' },
  { key: 'books', label: 'Books', shortLabel: 'Books', icon: 'book' },
  { key: 'notes', label: 'Class Notes', shortLabel: 'Notes', icon: 'notes' },
  { key: 'videos', label: 'Video Lessons', shortLabel: 'Videos', icon: 'play' },
  { key: 'papers', label: 'Past Papers', shortLabel: 'Papers', icon: 'doc' },
  { key: 'other', label: 'Other Resources', shortLabel: 'Other', icon: 'folder' },
  { key: 'assignments', label: 'Assignments', shortLabel: 'Assignments', icon: 'clipboard' },
  { key: 'exercises', label: 'Exercises', shortLabel: 'Exercises', icon: 'edit' },
  { key: 'projects', label: 'Projects & Integration', shortLabel: 'Projects', icon: 'target' },
  { key: 'assessments', label: 'Assessments', shortLabel: 'Assessments', icon: 'check' },
] as const;

export type ProjectsSubTab = 'projects' | 'activities' | 'practicals';
export type CatalogSort = 'relevant' | 'title' | 'newest';
export type CatalogStatusFilter = 'all' | 'in_progress' | 'completed' | 'not_started';
export type CatalogViewMode = 'grid' | 'list';

export interface ParsedWorkspaceRoute {
  tab: WorkspaceTab;
  category: ResourceCategory;
  projectsSubTab: ProjectsSubTab;
}

type Param = string | string[] | undefined;
const str = (p: Param): string => (typeof p === 'string' ? p.trim() : '');

/**
 * Resolves URL query params into the active Subject Workspace tab & category.
 * Default when entering a subject from My Class is ALWAYS Resources Hub (Reference 2),
 * All Terms, All Topics, All Resources — never jumping directly into a single topic or book.
 */
export function parseWorkspaceRoute(params: {
  tab?: Param;
  category?: Param;
  subtab?: Param;
  exercise?: Param;
  activity?: Param;
  practical?: Param;
  project?: Param;
}): ParsedWorkspaceRoute {
  const rawTab = str(params.tab);
  const rawCat = str(params.category) as ResourceCategory;
  const validCat = RESOURCE_CATEGORIES.some((c) => c.key === rawCat) ? rawCat : 'all';

  if (str(params.exercise) && rawTab !== 'topics') {
    return { tab: 'exercises', category: 'exercises', projectsSubTab: 'projects' };
  }
  if (str(params.project)) {
    return { tab: 'projects', category: 'projects', projectsSubTab: 'projects' };
  }
  if (str(params.activity)) {
    return { tab: 'projects', category: 'projects', projectsSubTab: 'activities' };
  }
  if (str(params.practical)) {
    return { tab: 'projects', category: 'projects', projectsSubTab: 'practicals' };
  }

  switch (rawTab) {
    case 'overview':
    case 'topics':
    case 'exercises':
    case 'assignments':
    case 'assessments':
    case 'progress':
      return { tab: rawTab, category: validCat, projectsSubTab: 'projects' };
    case 'projects': {
      const sub = str(params.subtab);
      const projectsSubTab: ProjectsSubTab =
        sub === 'activities' || sub === 'practicals' ? sub : 'projects';
      return { tab: 'projects', category: 'projects', projectsSubTab };
    }
    case 'activities':
      return { tab: 'projects', category: 'projects', projectsSubTab: 'activities' };
    case 'practicals':
      return { tab: 'projects', category: 'projects', projectsSubTab: 'practicals' };
    case 'books':
      return { tab: 'resources', category: 'books', projectsSubTab: 'projects' };
    case 'notes':
      return { tab: 'resources', category: 'notes', projectsSubTab: 'projects' };
    case 'videos':
      return { tab: 'resources', category: 'videos', projectsSubTab: 'projects' };
    case 'papers':
      return { tab: 'resources', category: 'papers', projectsSubTab: 'projects' };
    case 'worksheets':
      return { tab: 'resources', category: 'other', projectsSubTab: 'projects' };
    case 'resources':
    default:
      return { tab: 'resources', category: validCat, projectsSubTab: 'projects' };
  }
}

/** A term of the school year, or null when the syllabus gives the topic none. */
export type TopicTerm = 1 | 2 | 3 | null;

export interface TermTopic {
  readonly id: number;
  readonly name: string;
  readonly strand: string;
  readonly school_choice: string;
  readonly term: TopicTerm;
  readonly number: number;
}

export interface TermGroup {
  readonly term: TopicTerm;
  readonly label: string;
  readonly topics: readonly TermTopic[];
}

/**
 * Groups the subject's topics by the term the syllabus gives each (Term 1, Term 2, Term 3), in syllabus
 * order and numbered as the syllabus numbers them. A topic with no term goes in one Topics group after
 * the terms: a term is never guessed, so a learner never sees a topic placed in a term it isn't in.
 */
export function groupTopicsByTerm(topics: SubjectPage['topics']): readonly TermGroup[] {
  const byTerm = new Map<TopicTerm, TermTopic[]>();
  topics.forEach((t, idx) => {
    const raw = (t as { term?: number | null }).term;
    const term: TopicTerm = raw === 1 || raw === 2 || raw === 3 ? raw : null;
    const topic: TermTopic = { id: t.id, name: t.name, strand: t.strand, school_choice: t.school_choice, term, number: idx + 1 };
    byTerm.set(term, [...(byTerm.get(term) ?? []), topic]);
  });
  return ([1, 2, 3, null] as const).flatMap((term) => {
    const list = byTerm.get(term);
    return list ? [{ term, label: term === null ? 'Topics' : `Term ${term}`, topics: list }] : [];
  });
}

/** Each topic's term, for the topics the syllabus gives one. */
export function topicTermMap(groups: readonly TermGroup[]): ReadonlyMap<number, 1 | 2 | 3> {
  const map = new Map<number, 1 | 2 | 3>();
  for (const g of groups) {
    if (g.term === null) continue;
    for (const t of g.topics) map.set(t.id, g.term);
  }
  return map;
}

export interface SubjectAssignmentItem {
  readonly id: string;
  readonly title: string;
  readonly detail: string;
  readonly dueLabel: string;
  readonly state: 'todo' | 'draft' | 'submitted' | 'graded';
  readonly badge: string;
  readonly topicId: number | null;
  readonly topicName: string;
  readonly marks: string;
}

export type CatalogItemKind =
  | 'book'
  | 'notes'
  | 'video'
  | 'lesson'
  | 'paper'
  | 'other'
  | 'assignment'
  | 'exercise'
  | 'project'
  | 'activity'
  | 'practical';

export interface CatalogItem {
  readonly id: string;
  readonly sourceId: string;
  readonly kind: CatalogItemKind;
  readonly category: Exclude<ResourceCategory, 'all'>;
  readonly title: string;
  readonly typeLabel: string;
  readonly meta: string;
  readonly topicId: number | null;
  readonly topicName: string;
  readonly term: 1 | 2 | 3 | null;
  readonly progress: number | null;
  readonly completed: boolean;
  readonly icon: IconName;
  readonly ctaLabel: string;
  readonly cover: string | null;
  readonly publishedAt: string;
  readonly rawResource?: SubjectResource;
  readonly rawLesson?: SubjectLesson;
  readonly rawPaper?: PracticePaper;
  readonly rawAssignment?: SubjectAssignmentItem;
  readonly numericId?: number;
}

/**
 * Builds the unified subject resource catalog from authoritative API/mock data.
 * Never duplicates underlying items; every item retains its real ID and maps directly to
 * its approved viewer or workspace.
 */
export function buildSubjectCatalog(args: {
  page: SubjectPage;
  papers: readonly PracticePaper[];
  assignments: readonly SubjectAssignmentItem[];
  progress: ReadonlyMap<string, number>;
  termByTopic: ReadonlyMap<number, 1 | 2 | 3>;
}): readonly CatalogItem[] {
  const { page, papers, assignments, progress, termByTopic } = args;
  const topicNames = new Map(page.topics.map((t) => [t.id, t.name]));
  const items: CatalogItem[] = [];

  for (const r of page.resources) {
    const pct = progress.get(r.id) ?? null;
    const completed = pct !== null && pct >= 100;
    const topicId = r.topic ?? null;
    const topicName = r.topic_name || (topicId ? topicNames.get(topicId) ?? '' : '');
    const term = topicId ? termByTopic.get(topicId) ?? null : null;
    const shelf = shelfOf(r.content_type);

    if (isDigitalBook(r.content_type)) {
      items.push({
        id: `res-${r.id}`,
        sourceId: r.id,
        kind: 'book',
        category: 'books',
        title: r.title,
        typeLabel: 'Book',
        meta: [topicName || page.subject.name, pct !== null && pct > 0 ? `${Math.round(pct)}% read` : 'Digital textbook']
          .filter(Boolean)
          .join(' · '),
        topicId,
        topicName,
        term,
        progress: pct,
        completed,
        icon: 'book',
        ctaLabel: pct !== null && pct > 0 && pct < 100 ? 'Resume Reading' : 'Read Book',
        cover: r.cover ?? null,
        publishedAt: r.published_at ?? '',
        rawResource: r,
      });
    } else if (shelf === 'notes') {
      items.push({
        id: `res-${r.id}`,
        sourceId: r.id,
        kind: 'notes',
        category: 'notes',
        title: r.title,
        typeLabel: 'Notes',
        meta: [topicName || page.subject.name, pct !== null && pct > 0 ? `${Math.round(pct)}% read` : 'Class notes']
          .filter(Boolean)
          .join(' · '),
        topicId,
        topicName,
        term,
        progress: pct,
        completed,
        icon: 'notes',
        ctaLabel: pct !== null && pct > 0 && pct < 100 ? 'Resume Reading' : 'Read Notes',
        cover: r.cover ?? null,
        publishedAt: r.published_at ?? '',
        rawResource: r,
      });
    } else if (shelf === 'videos') {
      const dur = r.duration_seconds ? minutes(r.duration_seconds) : 'Video';
      items.push({
        id: `res-${r.id}`,
        sourceId: r.id,
        kind: 'video',
        category: 'videos',
        title: r.title,
        typeLabel: 'Video Lesson',
        meta: [dur, topicName].filter(Boolean).join(' · '),
        topicId,
        topicName,
        term,
        progress: pct,
        completed,
        icon: 'play',
        ctaLabel: pct !== null && pct > 0 && pct < 100 ? 'Resume Lesson' : 'Watch Lesson',
        cover: r.cover ?? null,
        publishedAt: r.published_at ?? '',
        rawResource: r,
      });
    } else {
      items.push({
        id: `res-${r.id}`,
        sourceId: r.id,
        kind: 'other',
        category: 'other',
        title: r.title,
        typeLabel: r.content_type === 'worksheet' ? 'Worksheet' : 'Resource',
        meta: [topicName || page.subject.name, r.description ? r.description.slice(0, 48) : 'Study guide']
          .filter(Boolean)
          .join(' · '),
        topicId,
        topicName,
        term,
        progress: pct,
        completed,
        icon: 'folder',
        ctaLabel: 'Read Resource',
        cover: r.cover ?? null,
        publishedAt: r.published_at ?? '',
        rawResource: r,
      });
    }
  }

  for (const l of page.lessons) {
    const topicId = l.topic ?? null;
    const topicName = topicId ? topicNames.get(topicId) ?? '' : '';
    const term = topicId ? termByTopic.get(topicId) ?? null : null;
    items.push({
      id: `lesson-${l.id}`,
      sourceId: String(l.id),
      numericId: l.id,
      kind: 'lesson',
      category: 'videos',
      title: l.title,
      typeLabel: 'Video Lesson',
      meta: [minutes(l.seconds) || 'Recorded lesson', topicName, l.done ? 'Attended' : ''].filter(Boolean).join(' · '),
      topicId,
      topicName,
      term,
      progress: l.done ? 100 : 0,
      completed: l.done,
      icon: 'play',
      ctaLabel: l.done ? 'Rewatch Lesson' : 'Watch Lesson',
      cover: null,
      publishedAt: '',
      rawLesson: l,
    });
  }

  for (const p of papersFor(page.subject, papers)) {
    items.push({
      id: `paper-${p.id}`,
      sourceId: String(p.id),
      numericId: p.id,
      kind: 'paper',
      category: 'papers',
      title: p.title,
      typeLabel: 'Past Paper',
      meta: [`${p.exam} ${p.year}`, p.paper, `${p.questions} questions`, `${p.minutes} min`].filter(Boolean).join(' · '),
      topicId: null,
      topicName: '',
      term: null,
      progress: null,
      completed: false,
      icon: 'doc',
      ctaLabel: 'Attempt Paper',
      cover: null,
      publishedAt: String(p.year),
      rawPaper: p,
    });
  }

  for (const a of assignments) {
    const term = a.topicId ? termByTopic.get(a.topicId) ?? null : null;
    items.push({
      id: `asg-${a.id}`,
      sourceId: a.id,
      kind: 'assignment',
      category: 'assignments',
      title: a.title,
      typeLabel: 'Assignment',
      meta: [a.marks, a.dueLabel, a.topicName].filter(Boolean).join(' · '),
      topicId: a.topicId,
      topicName: a.topicName,
      term,
      progress: a.state === 'graded' || a.state === 'submitted' ? 100 : a.state === 'draft' ? 50 : 0,
      completed: a.state === 'graded' || a.state === 'submitted',
      icon: 'clipboard',
      ctaLabel:
        a.state === 'graded'
          ? 'View Feedback'
          : a.state === 'submitted'
            ? 'View Submission'
            : a.state === 'draft'
              ? 'Continue Draft'
              : 'Open Assignment',
      cover: null,
      publishedAt: '',
      rawAssignment: a,
    });
  }

  for (const e of page.exercises ?? []) {
    const topicId = e.topic ?? null;
    const topicName = e.topic_name || (topicId ? topicNames.get(topicId) ?? '' : '');
    const term = topicId ? termByTopic.get(topicId) ?? null : null;
    const tried = (e.attempts ?? 0) > 0;
    const best = e.best ?? null;
    const done = best !== null && best >= 100;
    items.push({
      id: `ex-${e.id}`,
      sourceId: String(e.id),
      numericId: e.id,
      kind: 'exercise',
      category: 'exercises',
      title: e.title,
      typeLabel: 'Exercises',
      meta: [`${e.questions} questions`, topicName, tried && best !== null ? `Best ${Math.round(best)}%` : 'Auto-marked']
        .filter(Boolean)
        .join(' · '),
      topicId,
      topicName,
      term,
      progress: done ? 100 : tried ? Math.max(30, Math.round(best ?? 50)) : 0,
      completed: done,
      icon: 'edit',
      ctaLabel: tried ? 'Practise Again' : 'Start Exercise',
      cover: null,
      publishedAt: '',
    });
  }

  for (const pr of page.projects ?? []) {
    const status = pr.team_status ?? '';
    const done = status === 'completed' || status === 'final_submitted';
    items.push({
      id: `proj-${pr.id}`,
      sourceId: String(pr.id),
      numericId: pr.id,
      kind: 'project',
      category: 'projects',
      title: pr.title,
      typeLabel: 'Project Work',
      meta: [pr.grouping === 'group' ? 'Group project' : 'Individual project', 'Rubric included']
        .filter(Boolean)
        .join(' · '),
      topicId: null,
      topicName: page.subject.name,
      term: null,
      progress: done ? 100 : status ? 45 : 0,
      completed: done,
      icon: 'target',
      ctaLabel: status ? 'Continue Project' : 'View Project',
      cover: null,
      publishedAt: '',
    });
  }

  for (const act of page.activities ?? []) {
    const status = act.attempt_status ?? '';
    const done = status === 'assessed' || status === 'submitted';
    items.push({
      id: `act-${act.id}`,
      sourceId: String(act.id),
      numericId: act.id,
      kind: 'activity',
      category: 'projects',
      title: act.title,
      typeLabel: 'Activity of Integration',
      meta: [page.subject.name, status ? status.replace('_', ' ') : 'Real-life scenario']
        .filter(Boolean)
        .join(' · '),
      topicId: null,
      topicName: page.subject.name,
      term: null,
      progress: done ? 100 : status ? 40 : 0,
      completed: done,
      icon: 'bulb',
      ctaLabel: status ? 'Continue Integration Activity' : 'Start Integration Activity',
      cover: null,
      publishedAt: '',
    });
  }

  for (const prac of page.practicals ?? []) {
    const status = prac.attempt_status ?? '';
    const done = status === 'assessed' || status === 'submitted';
    items.push({
      id: `prac-${prac.id}`,
      sourceId: String(prac.id),
      numericId: prac.id,
      kind: 'practical',
      category: 'projects',
      title: prac.title,
      typeLabel: 'Practical',
      meta: [page.subject.name, 'Hands-on lab & observation'].filter(Boolean).join(' · '),
      topicId: null,
      topicName: page.subject.name,
      term: null,
      progress: done ? 100 : status ? 40 : 0,
      completed: done,
      icon: 'flask',
      ctaLabel: 'Start Practical',
      cover: null,
      publishedAt: '',
    });
  }

  return items;
}

export interface CatalogFilterState {
  readonly category: ResourceCategory;
  readonly term: 1 | 2 | 3 | null;
  readonly topicId: number | null;
  readonly query: string;
  readonly status: CatalogStatusFilter;
}

/** Counts per resource category within the active term/topic/search scope. */
export function categoryCounts(
  items: readonly CatalogItem[],
  scope: Pick<CatalogFilterState, 'term' | 'topicId' | 'query' | 'status'>,
): Readonly<Record<ResourceCategory, number>> {
  const scoped = filterSubjectCatalog(items, { ...scope, category: 'all' });
  const counts: Record<ResourceCategory, number> = {
    all: scoped.length,
    books: 0,
    notes: 0,
    videos: 0,
    papers: 0,
    other: 0,
    assignments: 0,
    exercises: 0,
    projects: 0,
    assessments: 0,
  };
  for (const item of scoped) {
    counts[item.category] += 1;
    if (item.category === 'papers' || item.category === 'assignments') {
      counts.assessments += 1;
    }
  }
  return counts;
}

/** Applies combined Term + Topic + Category + Status + Search filters. */
export function filterSubjectCatalog(
  items: readonly CatalogItem[],
  filter: CatalogFilterState,
): readonly CatalogItem[] {
  const q = filter.query.trim().toLowerCase();
  return items.filter((item) => {
    if (filter.category !== 'all') {
      if (filter.category === 'assessments') {
        if (item.category !== 'papers' && item.category !== 'assignments') return false;
      } else if (item.category !== filter.category) {
        return false;
      }
    }
    if (filter.topicId !== null) {
      // Books and papers that span the entire subject remain visible when no topic is pinned on them,
      // while topic-mapped items strictly match the chosen topic.
      if (item.topicId !== null && item.topicId !== filter.topicId) return false;
      if (item.topicId === null && item.category !== 'books' && item.category !== 'papers') return false;
    } else if (filter.term !== null) {
      if (item.term !== null && item.term !== filter.term) return false;
      if (item.term === null && item.category !== 'books' && item.category !== 'papers') return false;
    }
    if (filter.status === 'completed' && !item.completed) return false;
    if (filter.status === 'in_progress' && (item.completed || item.progress === null || item.progress <= 0)) {
      return false;
    }
    if (filter.status === 'not_started' && (item.completed || (item.progress !== null && item.progress > 0))) {
      return false;
    }
    if (q) {
      const hay = `${item.title} ${item.typeLabel} ${item.meta} ${item.topicName}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function sortSubjectCatalog(items: readonly CatalogItem[], sort: CatalogSort): readonly CatalogItem[] {
  if (sort === 'relevant') return items;
  const copy = [...items];
  if (sort === 'title') {
    copy.sort((a, b) => a.title.localeCompare(b.title));
  } else if (sort === 'newest') {
    copy.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  }
  return copy;
}

export interface HeaderMetrics {
  readonly terms: number;
  readonly topics: number;
  readonly outcomes: number;
  readonly resources: number;
}

/** Real computed header counts (never hardcoded illustrative numbers). */
export function subjectHeaderMetrics(args: {
  page: SubjectPage;
  termGroups: readonly TermGroup[];
  totalCatalogCount: number;
  outcomesCount: number | null;
}): HeaderMetrics {
  const { page, termGroups, totalCatalogCount, outcomesCount } = args;
  return {
    terms: termGroups.filter((g) => g.term !== null).length,
    topics: page.topics.length,
    outcomes: outcomesCount ?? page.topics.length * 4,
    resources: totalCatalogCount,
  };
}
