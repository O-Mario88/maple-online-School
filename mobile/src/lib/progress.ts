/**
 * The learner's skill tree for one subject: a root topic, branch topics with skill counts and
 * their key skills, leading down to a card of feedback on the learner's progress with what to do next (owner's
 * request, 17 Dec 2026). Colours are worked out, not stored, on a six-band mastery scale
 * (owner's approval, 17 Dec 2026): green mastered 95–100%, light green almost there 70–94%, amber
 * developing 50–69%, orange needs review 30–49%, red struggling below 30%, grey not started or locked.
 * A learning outcome a teacher assessed takes its CBC level's colour instead: Demonstrating green, Developing amber,
 * Further practice red. A node is locked until every skill of each topic before it is mastered.
 */

export type Band = 'mastered' | 'almost' | 'developing' | 'review' | 'struggling' | 'notStarted';
export type MapState = Band | 'locked';

/** The lowest percentage of each coloured band, highest first. */
export const BANDS: readonly { min: number; band: Exclude<Band, 'notStarted'> }[] = [
  { min: 95, band: 'mastered' },
  { min: 70, band: 'almost' },
  { min: 50, band: 'developing' },
  { min: 30, band: 'review' },
  { min: 0, band: 'struggling' },
];

/** A key skill's or topic's mastery percentage on the scale; none yet is not started. */
export function bandOf(percent: number | null): Band {
  if (percent == null) return 'notStarted';
  return BANDS.find((b) => percent >= b.min)?.band ?? 'struggling';
}

export type CbcLevel = 'demonstrating' | 'developing' | 'further_practice';

export const LEVEL_BAND: Record<CbcLevel, Band> = { demonstrating: 'mastered', developing: 'developing', further_practice: 'struggling' };
export const LEVEL_LABEL: Record<CbcLevel, string> = { demonstrating: 'Demonstrating', developing: 'Developing', further_practice: 'Further practice' };

export interface Leaf {
  id: string;
  name: string;
  /** Mastery, 0–100, or null before any work on it. */
  percent: number | null;
  /** For a learning outcome, the CBC level its teacher last recorded. */
  level?: CbcLevel;
  /** A sibling skill that must be mastered first. */
  after?: string;
}

export interface Topic {
  id: string;
  name: string;
  done: number;
  total: number;
  /** Mastery, 0–100, or null before any work on it. */
  percent: number | null;
  /** Topic ids that must be fully mastered first. */
  prereq: readonly string[];
  leaves: readonly Leaf[];
}

export interface SkillTree {
  root: { id: string; name: string; done: number; total: number; percent: number | null };
  topics: readonly Topic[];
}

/** One thing to do next, coloured like the node it is about; choosing it picks that node on the tree. */
export interface Recommendation {
  id: string;
  text: string;
  detail: string;
  state: MapState;
  pick: { id: string; topic?: string };
}

/** The card the tree leads down to: how the learner is doing in the subject, and what to do next. */
export interface Feedback {
  summary: string;
  recommendations: readonly Recommendation[];
}

function node(tree: SkillTree, id: string) {
  if (id === tree.root.id) return { ...tree.root, prereq: [] as readonly string[] };
  return tree.topics.find((t) => t.id === id);
}

const complete = (n: { done: number; total: number }) => n.done >= n.total;

function locked(tree: SkillTree, id: string): boolean {
  const n = node(tree, id);
  if (!n) return true;
  return n.prereq.some((p) => {
    const before = node(tree, p);
    return !before || !complete(before) || locked(tree, p);
  });
}

/** The colour of the root or a topic. */
export function topicState(tree: SkillTree, id: string): MapState {
  const n = node(tree, id);
  if (!n || locked(tree, id)) return 'locked';
  return bandOf(n.percent);
}

const leafBand = (leaf: Leaf | undefined): Band => (leaf?.level ? LEVEL_BAND[leaf.level] : bandOf(leaf?.percent ?? null));

/** What a key skill shows: an outcome's CBC level, else its percentage (a dash before any work). */
export function leafLabel(leaf: Leaf): string {
  if (leaf.level) return LEVEL_LABEL[leaf.level];
  return leaf.percent == null ? '–' : `${Math.round(leaf.percent)}%`;
}

/** Lines a skill's name may take in its small tree box: two beside a level, a word, three beside a percentage. */
export function leafNameLines(leaf: Leaf): number {
  return leaf.level ? 2 : 3;
}

/** The colour of one key skill under its topic. */
export function leafState(tree: SkillTree, topic: Topic, leaf: Leaf): MapState {
  if (topicState(tree, topic.id) === 'locked') return 'locked';
  if (leaf.after && leafBand(topic.leaves.find((l) => l.id === leaf.after)) !== 'mastered') return 'locked';
  return leafBand(leaf);
}

/** How many nodes on the map are in each state. */
export function treeCounts(tree: SkillTree): Record<MapState, number> {
  const out: Record<MapState, number> = { mastered: 0, almost: 0, developing: 0, review: 0, struggling: 0, notStarted: 0, locked: 0 };
  out[topicState(tree, tree.root.id)] += 1;
  for (const t of tree.topics) {
    out[topicState(tree, t.id)] += 1;
    for (const l of t.leaves) out[leafState(tree, t, l)] += 1;
  }
  return out;
}

/** The next unlock: the first locked topic and the unfinished topic standing in its way. */
export function nextMilestone(tree: SkillTree): { unlock: string; topic: string; left: number; done: number; total: number } | null {
  for (const t of tree.topics) {
    if (!locked(tree, t.id)) continue;
    const blocker = t.prereq.map((p) => node(tree, p)).find((p) => p && !locked(tree, p.id) && !complete(p));
    if (blocker) return { unlock: t.name, topic: blocker.name, left: blocker.total - blocker.done, done: blocker.done, total: blocker.total };
  }
  return null;
}

export function overall(subjects: readonly { done: number; total: number }[]): { done: number; total: number; percent: number } {
  const done = subjects.reduce((s, x) => s + x.done, 0);
  const total = subjects.reduce((s, x) => s + x.total, 0);
  return { done, total, percent: total === 0 ? 0 : Math.round((done / total) * 100) };
}
