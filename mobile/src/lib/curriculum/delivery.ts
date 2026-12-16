/**
 * A school's curriculum delivery for its leaders (docs/curriculum-cbc.md, 7e; specification §54): the words and table
 * rows for Admin › Academics › Curriculum Delivery. Each figure is a count of records, done of the whole: topics taught,
 * resources published, schemes of work approved, outcomes assessed, work handed in. None is a mark, and no teacher or
 * learner is ranked.
 */
import type { components } from '@/lib/api/schema';

export type SchoolDelivery = components['schemas']['SchoolDelivery'];
export type ClassDelivery = components['schemas']['ClassDelivery'];
export type SubjectDelivery = components['schemas']['SubjectDelivery'];
export type ClassDeliveryDetail = components['schemas']['ClassDeliveryDetail'];
export type DeliveryCounts = components['schemas']['DeliveryCounts'];
export type TopicDelivery = ClassDeliveryDetail['topics'][number];
type Count = DeliveryCounts['topics'];

/** Said once above a class's delivery. */
export const DELIVERY_NOTE =
  'Counted from the lessons held, the term’s schemes of work, the resources published and the levels teachers recorded. Nothing here is a mark, and no teacher or learner is ranked.';

const NOTHING = '—';

/** "2/3", or a dash when there is nothing to count. */
export function ratio(c: Count): string {
  return c.of > 0 ? `${c.done}/${c.of}` : NOTHING;
}

/** "42%", or a dash when there is nothing to count. */
export function share(c: Count): string {
  return c.of > 0 ? `${Math.round((c.done * 100) / c.of)}%` : NOTHING;
}

/** A class's one scheme of work is approved or not; a subject's are counted. */
export function schemeCell(c: Count): string {
  if (c.of === 0) return NOTHING;
  if (c.of === 1) return c.done === 1 ? 'Approved' : 'Not approved';
  return `${c.done}/${c.of} approved`;
}

const sum = (...cs: Count[]): Count => cs.reduce((a, c) => ({ done: a.done + c.done, of: a.of + c.of }), { done: 0, of: 0 });

/** Every hand-in of an Activity of Integration, project or practical, together. */
function handIns(d: DeliveryCounts): Count {
  return sum(d.integration, d.projects, d.practicals);
}

/** One row per class for the Academics table: #, Class, Teacher, then its counts. */
export function deliveryClassRows(d: SchoolDelivery): string[][] {
  return d.classes.map((c, i) => [
    String(i + 1),
    c.class.name,
    c.teacher || 'No class teacher',
    ratio(c.topics),
    ratio(c.resourced),
    schemeCell(c.schemes),
    ratio(c.outcomes),
    share(c.assessment),
    share(handIns(c)),
    String(c.outstanding),
    String(c.to_support),
  ]);
}

/** One row per subject: #, Subject, Classes, then its classes' counts added up, each kind of hand-in apart. */
export function deliverySubjectRows(d: SchoolDelivery): string[][] {
  return d.subjects.map((s, i) => [
    String(i + 1),
    s.subject.name,
    String(s.classes),
    ratio(s.topics),
    ratio(s.resourced),
    schemeCell(s.schemes),
    ratio(s.outcomes),
    share(s.assessment),
    share(s.integration),
    share(s.projects),
    share(s.practicals),
    String(s.to_support),
  ]);
}

/** The class a row's menu names, by its name as the table shows it. */
export function deliveryClassNamed(d: SchoolDelivery | undefined, name: string): number | undefined {
  return d?.classes.find((c) => c.class.name === name)?.class.id;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const handInLine = (c: Count) => (c.of > 0 ? `${c.done} of ${c.of} hand-ins` : 'None set');

/** A class's or subject's delivery spelt out, a label and its words for each measure. */
export function deliveryLines(c: DeliveryCounts): { label: string; value: string }[] {
  const lessons = c.lessons > 0 ? `${plural(c.lessons, 'lesson', 'lessons')} held` : 'no lessons held yet';
  const own = c.own_resources > 0 ? ` · ${c.own_resources} the school’s own` : '';
  const scheme = c.schemes.of > 1 ? `${c.schemes.done} of ${c.schemes.of} approved` : c.schemes.done > 0 ? 'Approved' : 'Not approved yet';
  const weeks = c.scheme_weeks.of > 0 ? `${c.scheme_weeks.done} of ${c.scheme_weeks.of} weeks reflected on` : 'no weeks planned yet';
  return [
    { label: 'Topics taught', value: `${c.topics.done} of ${c.topics.of} · ${lessons}` },
    { label: 'Published resources', value: c.resources > 0 ? `${c.resources} on ${c.resourced.done} of ${c.resourced.of} topics${own}` : 'None yet' },
    { label: 'Scheme of work', value: `${scheme} · ${weeks}` },
    { label: 'Learning outcomes assessed', value: c.outcomes.of > 0 ? `${c.outcomes.done} of ${c.outcomes.of}` : 'None on the curriculum yet' },
    {
      label: 'Continuous assessment',
      value: c.assessment.of > 0 ? `${c.assessment.done} of ${c.assessment.of} learner outcomes assessed (${share(c.assessment)})` : NOTHING,
    },
    { label: 'Activities of Integration', value: handInLine(c.integration) },
    { label: 'Projects', value: handInLine(c.projects) },
    { label: 'Practicals', value: handInLine(c.practicals) },
    { label: 'Outstanding activities', value: c.outstanding > 0 ? `${c.outstanding} not handed in by everyone` : 'None' },
    { label: 'Learners to support', value: String(c.to_support) },
  ];
}

/** "Taught · 2 lessons held · 3 resources, 1 the school's own · 2 of 2 outcomes assessed". */
export function topicLine(t: TopicDelivery): string {
  const weeks =
    t.scheme_weeks.of > 0
      ? `planned in ${plural(t.scheme_weeks.of, 'scheme week', 'scheme weeks')}${t.scheme_weeks.done > 0 ? `, ${t.scheme_weeks.done} reflected on` : ''}`
      : '';
  const resources = t.resources > 0 ? `${plural(t.resources, 'resource', 'resources')}${t.own_resources > 0 ? `, ${t.own_resources} the school’s own` : ''}` : 'no resources yet';
  return [
    t.taught ? 'Taught' : 'Not taught yet',
    t.lessons > 0 ? `${plural(t.lessons, 'lesson', 'lessons')} held` : '',
    weeks,
    resources,
    t.outcomes.of > 0 ? `${t.outcomes.done} of ${t.outcomes.of} ${t.outcomes.of === 1 ? 'outcome' : 'outcomes'} assessed` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}
