/**
 * Reading a national curriculum programme (GET /api/v1/curriculum/programmes/{country}/):
 * subject counts, the rules for one class, and plain-language descriptions.
 */
import type { components } from '@/lib/api/schema';

export type Programme = components['schemas']['Programme'];
export type ProgrammeTrack = Programme['tracks'][number];
export type ProgrammeLevel = ProgrammeTrack['levels'][number];
export type ProgrammeClass = ProgrammeLevel['classes'][number];
export type ProgrammeRule = components['schemas']['ProgrammeRule'];
export type LevelCurriculum = components['schemas']['LevelCurriculum'];
export type FrameworkElement = LevelCurriculum['elements'][number];

export function subjectCounts(c: ProgrammeClass): { compulsory: number; electives: number } {
  const compulsory = c.subjects.filter((s) => s.compulsory).length;
  return { compulsory, electives: c.subjects.length - compulsory };
}

export function rulesFor(rules: readonly ProgrammeRule[], className: string): ProgrammeRule[] {
  return rules.filter((r) => r.classes.includes(className));
}

/** Subject codes to names, across the whole track. */
export function subjectNames(track: ProgrammeTrack): Map<string, string> {
  const names = new Map<string, string>();
  for (const level of track.levels) {
    for (const c of level.classes) {
      for (const s of c.subjects) names.set(s.code, s.name);
    }
  }
  return names;
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** "a, b and c" */
export function joinAnd(items: readonly string[], last = 'and'): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} ${last} ${items[items.length - 1]}`;
}

function named(codes: readonly string[], names: ReadonlyMap<string, string>): string[] {
  return codes.map((c) => names.get(c) ?? c);
}

/** One sentence a parent or teacher can read. Empty for rules shown elsewhere. */
export function describeRule(rule: ProgrammeRule, names: ReadonlyMap<string, string>): string {
  const note = text(rule.note);
  const withNote = (sentence: string) => (note ? `${sentence} ${note}` : sentence);
  switch (rule.kind) {
    case 'elective_limit':
      if (typeof rule.min_electives === 'number' && typeof rule.max_electives === 'number') {
        return withNote(`Learners choose ${electiveRange(rule.min_electives, rule.max_electives)}.`);
      }
      return withNote(`Learners choose up to ${Number(rule.max_electives)} electives.`);
    case 'exam': {
      const subjects = named(strings(rule.subjects), names);
      const title = `${text(rule.board)} ${text(rule.name)}`.trim();
      return withNote(subjects.length > 0 ? `${title}: ${joinAnd(subjects)}.` : `${title} is sat in this class.`);
    }
    case 'components': {
      const parts = strings(rule.components);
      return rule.choose === 1 ? `One of: ${joinAnd(parts, 'or')}.` : `Covers ${joinAnd(parts)}.`;
    }
    case 'alternative':
    case 'principal_subjects':
      return note;
    case 'approach':
      return `${approachLabel(text(rule.approach))}: ${strings(rule.structure).join(' → ')}.`;
    default:
      return '';
  }
}

function approachLabel(approach: string): string {
  switch (approach) {
    case 'thematic':
      return 'Thematic curriculum';
    case 'competency_based':
      return 'Competency-based curriculum';
    default:
      return 'Subject-based curriculum';
  }
}

export interface Combination {
  code: string;
  subjects: string;
}

export function combinationsFor(rules: readonly ProgrammeRule[], className: string, names: ReadonlyMap<string, string>): Combination[] {
  const rule = rulesFor(rules, className).find((r) => r.kind === 'combinations');
  if (!rule || !Array.isArray(rule.combinations)) return [];
  return rule.combinations.flatMap((c: unknown) => {
    if (typeof c !== 'object' || c === null) return [];
    const { code, subjects } = c as { code?: unknown; subjects?: unknown };
    return [{ code: text(code), subjects: joinAnd(named(strings(subjects), names)) }];
  });
}

export interface SubjectGroup {
  code: string;
  name: string;
  subjects: string[];
}

export function groupsFor(rules: readonly ProgrammeRule[], className: string, names: ReadonlyMap<string, string>): SubjectGroup[] {
  const rule = rulesFor(rules, className).find((r) => r.kind === 'subject_groups');
  if (!rule || !Array.isArray(rule.groups)) return [];
  return rule.groups.flatMap((g: unknown) => {
    if (typeof g !== 'object' || g === null) return [];
    const { code, name, subjects } = g as { code?: unknown; name?: unknown; subjects?: unknown };
    return [{ code: text(code), name: text(name), subjects: named(strings(subjects), names) }];
  });
}

const NUMBER_WORDS = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

const numberWord = (n: number) => NUMBER_WORDS[n] ?? String(n);

/** "exactly one elective", "one or two electives" — the server's wording (curriculum/combination.go). */
export function electiveRange(min: number, max: number): string {
  const noun = max === 1 ? 'elective' : 'electives';
  return min === max ? `exactly ${numberWord(min)} ${noun}` : `${numberWord(min)} or ${numberWord(max)} ${noun}`;
}

/** A subject taken in place of others, by code: General Science for Biology, Chemistry and Physics. */
export interface ArrangedAlternative {
  subject: string;
  replaces: string[];
}

export interface LearnerRules {
  /** The class's elective range; null when a learner's combination isn't checked there. */
  electives: { min: number; max: number } | null;
  /** Alternatives taken only when a school arranges them (General Science, Sign Language): never a learner's own pick. */
  approvalOnly: ArrangedAlternative[];
  /** Alternatives a learner may choose themselves in place of a compulsory subject (Kenya's Core Mathematics). */
  swaps: ArrangedAlternative[];
}

/** The rules the server checks when a learner saves their subjects for a class. */
export function learnerRules(rules: readonly ProgrammeRule[], className: string): LearnerRules {
  const own = rulesFor(rules, className);
  const limit = own.find((r) => r.kind === 'elective_limit' && typeof r.min_electives === 'number' && typeof r.max_electives === 'number');
  return {
    electives: limit ? { min: Number(limit.min_electives), max: Number(limit.max_electives) } : null,
    approvalOnly: own.filter((r) => r.kind === 'alternative' && text(r.requires) !== '').map((r) => ({ subject: text(r.subject), replaces: strings(r.replaces) })),
    swaps: own.filter((r) => r.kind === 'alternative' && text(r.requires) === '').map((r) => ({ subject: text(r.subject), replaces: strings(r.replaces) })),
  };
}

/** "p. 12", "pp. 11–12" */
export function pagesLabel(pages: string): string {
  if (!pages) return '';
  return /[–,-]/.test(pages) ? `pp. ${pages}` : `p. ${pages}`;
}

/** The source pages a rule names, if any. */
export function rulePages(rule: ProgrammeRule): string {
  const source = rule.source as { pages?: unknown } | undefined;
  return pagesLabel(text(source?.pages));
}

export interface PeriodRow {
  name: string;
  periods: number;
}

export interface Periods {
  minutes: number;
  total: number;
  note: string;
  pages: string;
  rows: PeriodRow[];
}

/**
 * A class's recommended periods a week: subjects (most first), then electives and the school's own periods. A timed
 * subject that is one of the class's `electives` or an alternative says so.
 */
export function periodsFor(
  rules: readonly ProgrammeRule[],
  className: string,
  names: ReadonlyMap<string, string>,
  electives: ReadonlySet<string> = new Set(),
): Periods | null {
  const own = rulesFor(rules, className);
  const rule = own.find((r) => r.kind === 'periods');
  if (!rule || typeof rule.subjects !== 'object' || rule.subjects === null) return null;
  const alternatives = new Set(own.filter((r) => r.kind === 'alternative').map((r) => text(r.subject)));
  const subjects = Object.entries(rule.subjects as Record<string, unknown>)
    .filter((e): e is [string, number] => typeof e[1] === 'number')
    .map(([code, periods]) => ({ name: `${names.get(code) ?? code}${timedAs(code, alternatives, electives)}`, periods }))
    .sort((a, b) => b.periods - a.periods || a.name.localeCompare(b.name));
  const extra: PeriodRow[] = [];
  if (typeof rule.electives === 'number') extra.push({ name: 'Each elective', periods: rule.electives });
  if (typeof rule.practical_electives === 'number') extra.push({ name: 'A practical elective', periods: rule.practical_electives });
  const other = Array.isArray(rule.other)
    ? rule.other.flatMap((o: unknown) => {
        const { name, periods } = (o ?? {}) as { name?: unknown; periods?: unknown };
        return typeof periods === 'number' ? [{ name: text(name), periods }] : [];
      })
    : [];
  return { minutes: Number(rule.minutes), total: Number(rule.total), note: text(rule.note), pages: rulePages(rule), rows: [...subjects, ...extra, ...other] };
}

function timedAs(code: string, alternatives: ReadonlySet<string>, electives: ReadonlySet<string>): string {
  if (alternatives.has(code)) return ' (alternative)';
  return electives.has(code) ? ' (elective)' : '';
}

export interface FrameworkSection {
  kind: FrameworkElement['kind'];
  title: string;
  pages: string;
  /** False for values: they shape teaching and are never scored. */
  assessed: boolean;
  items: FrameworkElement[];
}

const SECTION_TITLES: readonly [FrameworkElement['kind'], string][] = [
  ['key_learning_outcome', 'Key Learning Outcomes'],
  ['generic_skill', 'Generic skills'],
  ['value', 'Values'],
  ['cross_cutting_issue', 'Cross-cutting issues'],
];

/**
 * A document's name read as one phrase that keeps its level: "Advanced Secondary Biology Syllabus" from "Advanced
 * Secondary Curriculum: Biology Syllabus", and "Lower Secondary Curriculum Framework" from "Lower Secondary Curriculum:
 * Curriculum Framework".
 */
function shortTitle(title: string): string {
  return title.replace(' Curriculum: ', ' ');
}

/**
 * A curriculum's framework elements by kind, in the framework's order, each kind with its pages, and the document they
 * are in when it is not the curriculum's own source.
 */
export function frameworkSections(c: LevelCurriculum): FrameworkSection[] {
  return SECTION_TITLES.flatMap(([kind, title]) => {
    const items = c.elements.filter((e) => e.kind === kind);
    if (items.length === 0) return [];
    const pages = [...new Set(items.map((i) => i.pages).filter(Boolean))].join(', ');
    // A response cached from before the source field has none: the API caches the programme for ten minutes.
    const sources = [...new Set(items.map((i) => shortTitle(i.source ?? '')).filter(Boolean))].join(', ');
    const label = [sources, pagesLabel(pages)].filter(Boolean).join(', ');
    return [{ kind, title, pages: label, assessed: items.every((i) => i.assessed), items }];
  });
}
