/** Turns the network API's posts into what the designed feed and learning space draw. */
import { iconArt, type Picture } from '@/components/picture';
import type { components } from '@/lib/api/schema';
import { shortDate } from '@/lib/format/dates';

import type { FeedAuthor, FeedPost, PostMedia, Topic } from './feed';
import type { FeedItem, NetPerson } from './learner-home';

export type ApiNetPost = components['schemas']['NetPost'];

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK_DAYS = 7;

/** "Just now", "40m ago", "4h ago", "1d ago", then the date. */
export function agoLabel(iso: string, now: Date = new Date()): string {
  const ms = now.getTime() - new Date(iso).getTime();
  if (ms < MINUTE) return 'Just now';
  if (ms < HOUR) return `${Math.floor(ms / MINUTE)}m ago`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)}h ago`;
  if (ms < WEEK_DAYS * DAY) return `${Math.floor(ms / DAY)}d ago`;
  return shortDate(iso, now);
}

const SCHOOL_KINDS: Readonly<Record<string, string>> = { primary: 'Primary School', secondary: 'Secondary School', tertiary: 'Institution', university: 'Institution' };
const schoolKind = (k: string) => SCHOOL_KINDS[k] ?? 'School';
const PERSON = iconArt('person', 'slate');
const SCHOOL = iconArt('building', 'blue');
const pic = (url: string | null, apiBase: string, fallback: Picture): Picture => (url ? { uri: apiBase + url } : fallback);

function author(p: ApiNetPost, apiBase: string): FeedAuthor {
  if (p.school) return { name: p.school.name, verified: p.school.verified, context: schoolKind(p.school.kind), avatar: SCHOOL, school: true, schoolId: p.school.id };
  return {
    name: p.author.name,
    badge: p.author.role === 'teacher' ? 'Teacher' : undefined,
    context: p.author.place || p.level_name,
    avatar: pic(p.author.photo_url, apiBase, PERSON),
  };
}

function chip(p: ApiNetPost): FeedPost['chip'] {
  if (p.status === 'pending') return { label: 'Waiting for a moderator', icon: 'shield', tone: 'amber' };
  if (p.kind === 'idea') return { label: 'Teaching Idea', icon: 'chart', tone: 'blue' };
  if (p.kind === 'question' && p.author.role === 'student') return { label: 'Question from Learners', icon: 'help', tone: 'blue' };
  return undefined;
}

function media(p: ApiNetPost, apiBase: string, own: boolean, now: Date): PostMedia | undefined {
  const images = p.images.map((u) => ({ uri: apiBase + u }));
  if (p.kind === 'question' && own) return { kind: 'responses', count: p.answers, action: 'View & Give Feedback', ...(images[0] ? { image: images[0] } : {}) };
  if (p.kind === 'question' && p.author.role === 'student') return { kind: 'question', answers: p.answers, last: '', faces: [] };
  if (p.kind === 'vacancy') return { kind: 'vacancy', title: p.title || 'Teaching vacancy', meta: [p.title ? p.body : '', p.due_at ? `Apply by: ${shortDate(p.due_at, now)}` : ''].filter(Boolean).join(' · '), action: 'Apply Now' };
  if (p.resource) {
    const resource = { name: p.resource.name, size: p.resource.size, kind: p.resource.kind };
    if (p.concept) return { kind: 'concept', centre: p.concept.centre, nodes: p.concept.nodes, resource };
    return { kind: 'resource', resource, ...(images[0] ? { image: images[0] } : {}) };
  }
  if (images.length) return { kind: 'grid', images };
  return undefined;
}

const KIND_TOPICS: Readonly<Record<string, readonly Topic[]>> = {
  idea: ['ideas'],
  resource: ['resources'],
  event: ['events'],
  vacancy: ['opportunities'],
  project: ['collaborations'],
  question: ['learning'],
};

function topics(p: ApiNetPost): Topic[] {
  const out: Topic[] = [...(KIND_TOPICS[p.kind] ?? [])];
  if (p.school) {
    out.push('schools');
    if (p.school.kind === 'primary') out.push('primary');
    else if (p.school.kind === 'secondary') out.push('secondary');
    else out.push('institutions');
  } else if (p.author.role === 'teacher') out.push('teachers');
  else if (p.author.role === 'student') out.push('learners');
  if (p.following) out.push('following');
  if (p.resource) out.push('resources');
  if (p.kind === 'question' && p.author.role === 'student') out.push('from-learners');
  return [...new Set(out)];
}

/** A post as a feed card; `viewer` marks the viewer's own questions, which link to their answers. */
export function feedPostFrom(p: ApiNetPost, apiBase: string, now: Date = new Date(), viewer?: number): FeedPost {
  const m = media(p, apiBase, viewer === p.author.id, now);
  return {
    id: String(p.id),
    author: author(p, apiBase),
    ago: agoLabel(p.created_at, now),
    follow: p.school != null,
    ...(chip(p) ? { chip: chip(p) } : {}),
    ...(p.title ? { title: p.title } : {}),
    // A vacancy's details are on its card.
    body: p.kind === 'vacancy' && p.title ? '' : p.body,
    ...(m ? { media: m } : {}),
    reactions: p.likes,
    comments: p.comments,
    shares: p.shares,
    topics: topics(p),
    liked: p.liked,
    saved: p.saved,
    following: p.following,
  };
}

function person(p: ApiNetPost, apiBase: string): NetPerson {
  return {
    name: p.author.name,
    badge: p.author.role === 'teacher' ? 'Teacher' : undefined,
    context: p.author.role === 'student' ? p.level_name : p.author.place,
    avatar: pic(p.author.photo_url, apiBase, PERSON),
  };
}

/** A post in the learner's learning space, or null for kinds it doesn't show. */
export function learnerItemFrom(p: ApiNetPost, apiBase: string, now: Date = new Date()): FeedItem | null {
  const mine = { answered: p.answered, joined: p.joined, helpful: p.helpful, saved: p.saved };
  const base = { id: String(p.id), author: person(p, apiBase), ago: agoLabel(p.created_at, now), mine };
  const image = p.images[0] ? { image: { uri: apiBase + p.images[0] } } : {};
  const level = [p.level_name, p.subject].filter(Boolean).join(' ');
  if (p.kind === 'question')
    return { ...base, kind: 'question', tag: level ? `Question (${level})` : 'Question', title: p.title || p.body, prompt: p.title ? p.body : '', ...image, answered: p.answers, due: p.due_at };
  if (p.kind === 'project') return { ...base, kind: 'project', tag: p.level_name ? `${p.level_name} Project` : 'Project', title: p.title || p.body, body: p.title ? p.body : '', ...image };
  if (p.resource)
    return {
      ...base,
      kind: 'resource',
      tag: p.author.role === 'student' ? 'From a Fellow Learner' : 'From My Teachers',
      body: p.body,
      file: { name: p.resource.name, size: p.resource.size },
      ...image,
      helpful: p.helpfuls,
      comments: p.comments,
    };
  return null;
}
