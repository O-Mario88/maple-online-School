/** What the School Network's search box finds, in the groups its list shows. */
import type { components } from '@/lib/api/schema';

export type NetworkFound = components['schemas']['NetworkFound'];

export interface FoundRow {
  key: string;
  title: string;
  detail: string;
  href: string;
}

export interface FoundGroup {
  title: 'Schools' | 'Teachers' | 'Posts' | 'Opportunities';
  rows: FoundRow[];
}

/** The fewest letters worth searching for, as the server asks. */
export const MIN_SEARCH = 2;

const KIND_WORDS: Readonly<Record<string, string>> = { post: 'Post', question: 'Question', project: 'Project', idea: 'Teaching Idea', resource: 'Resource', event: 'Event' };

const joined = (parts: readonly string[], by: string) => parts.filter(Boolean).join(by);
const list = (words: readonly string[]) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : (words[0] ?? ''));
const postHref = (id: number) => `/network?post=${id}`;
const schoolHref = (slug: string) => `/network/schools/${slug}`;

/** The groups with something in them, in the approved order. */
export function foundGroups(f: NetworkFound): FoundGroup[] {
  const groups: FoundGroup[] = [
    { title: 'Schools', rows: f.schools.map((s) => ({ key: s.slug, title: s.name, detail: joined([s.town, list(s.levels)], ' · '), href: schoolHref(s.slug) })) },
    { title: 'Teachers', rows: f.teachers.map((t) => ({ key: t.handle, title: t.name, detail: joined([t.subject, t.school], ' · '), href: `/@${t.handle}` })) },
    { title: 'Posts', rows: f.posts.map((p) => ({ key: String(p.id), title: p.title, detail: joined([KIND_WORDS[p.kind] ?? 'Post', joined([p.by, p.school], ', ')], ' · '), href: postHref(p.id) })) },
    { title: 'Opportunities', rows: f.opportunities.map((o, i) => ({ key: `${o.slug}-${o.post}-${i}`, title: o.title, detail: o.school, href: o.post ? postHref(o.post) : schoolHref(o.slug) })) },
  ];
  return groups.filter((g) => g.rows.length > 0);
}

/** The design build's sample answer (the approved drawing's), narrowed by what is typed. */
export function sampleFound(words: string): NetworkFound {
  const all: NetworkFound = {
    schools: [
      { slug: 'kampala-hill-school', name: 'Kampala Hill School', town: 'Kampala', levels: ['O-Level', 'A-Level'] },
      { slug: 'kampala-science-academy', name: 'Kampala Science Academy', town: 'Kampala', levels: ['O-Level'] },
    ],
    teachers: [{ handle: 'sarah-kimani', name: 'Sarah N.', subject: 'Mathematics', school: 'Kampala Hill School' }],
    posts: [{ id: 1, kind: 'idea', title: 'Active Learning in Large Classes', by: 'Sarah N.', school: 'Kampala Hill School' }],
    opportunities: [{ title: 'Mathematics Teacher (Secondary)', school: 'Kampala Hill School', slug: 'kampala-hill-school', post: 0 }],
  };
  const has = (x: object) => JSON.stringify(x).toLowerCase().includes(words.toLowerCase());
  return { schools: all.schools.filter(has), teachers: all.teachers.filter(has), posts: all.posts.filter(has), opportunities: all.opportunities.filter(has) };
}
