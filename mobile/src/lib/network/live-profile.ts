/**
 * A real school's School Network profile, drawn like the sample (reference 6's institution page) from
 * its listing (/network/schools/) and its own posts. Only what the school published is shown: a pass
 * rate, learner count or founding year it left out is left out here too.
 */
import type { Picture } from '@/components/picture';
import { apiLink } from '@/lib/api/api-url';
import type { components } from '@/lib/api/schema';
import { schoolDay } from '@/lib/format/dates';

import type { SchoolCard } from './feed';
import { profileHref, SPACE_FRAMES } from './frames';
import { agoLabel, type ApiNetPost, feedPostFrom } from './from-api';
import { dayParts } from './live-feed';
import type { SchoolProfile } from './profile';
import { formatDay } from './school-network';

type ApiSchool = components['schemas']['NetworkSchool'];

export interface ProfileArt {
  banner: Picture;
  crest: Picture;
  photo: Picture;
}

const n = (x: number) => x.toLocaleString('en-GB');
const and = (xs: readonly string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} & ${xs.at(-1)}` : (xs[0] ?? ''));
const firstLine = (p: ApiNetPost) => p.title || p.body.split('\n')[0];
/** A post's first sentence, with any emoji that closes it, as the design names the latest update. */
const firstSentence = (p: ApiNetPost) => p.title || (/^.+?[.!?](?:\s*\p{Extended_Pictographic}\uFE0F?)*(?=\s|$)/u.exec(firstLine(p))?.[0] ?? firstLine(p));

function place(s: ApiSchool): string {
  const parts = [s.town, s.district].filter((x, i, all) => x && all.indexOf(x) === i);
  return [...parts, 'Uganda'].join(', ');
}

function highlights(s: ApiSchool, now: Date): SchoolProfile['highlights'] {
  const out: SchoolProfile['highlights'][number][] = [];
  if (s.learners > 0) out.push({ value: n(s.learners), label: 'Learners', icon: 'people' });
  if (s.pass_rate) out.push({ value: `${s.pass_rate.rate}%`, label: 'Pass Rate', icon: 'trophy' });
  if (s.teachers > 0) out.push({ value: n(s.teachers), label: 'Teachers', icon: 'cap' });
  else if (s.programs.length) out.push({ value: n(s.programs.length), label: 'Programs', icon: 'cap' });
  if (s.established) out.push({ value: n(now.getFullYear() - s.established), label: 'Years', icon: 'library' });
  return out;
}

function admissions(s: ApiSchool, now: Date): SchoolProfile['admissions'] {
  const { opens, deadline, requirements } = s.admissions;
  const today = schoolDay(now);
  const status = opens && opens > today ? `Opens ${formatDay(opens)}` : deadline && deadline < today ? 'Closed' : 'Now Open';
  return { status, detail: deadline ? `Apply by ${formatDay(deadline)}.` : 'Admissions are open all year.', steps: requirements };
}

type Stat = SchoolCard['stats'][number];
type Lines = { value: string; label: string } | null;

/** A list over a card stat's two lines: "A Level," over "IGCSE", "STEM, Arts" over "& Sports"; one item over `one`. */
function twoLines(items: readonly string[], one: string, joinPair = false): Lines {
  if (!items.length) return null;
  if (items.length === 1) return { value: items[0], label: one };
  if (items.length === 2 && !joinPair) return { value: `${items[0]},`, label: items[1] };
  return { value: items.slice(0, -1).join(', '), label: `& ${items.at(-1)}` };
}

const stat = (lines: Lines, icon: Stat['icon']): Stat[] => (lines ? [{ ...lines, icon }] : []);

/** The card's stats as the design's: learners, curricula, day or boarding, and programmes. */
function cardStats(s: ApiSchool): Stat[] {
  return [
    ...stat(s.learners > 0 ? { value: n(s.learners), label: 'Learners' } : null, 'cap'),
    ...stat(twoLines(s.curricula, 'Curriculum'), 'award'),
    ...stat(twoLines(s.stay.split(' & '), 'School', true), 'building'),
    ...stat(twoLines(s.programs, 'Programme', true), 'leaf'),
  ];
}

/**
 * A listed school's card for the feed's right column: what it published, and its real links. It is marked
 * "Featured" only while Maple is featuring it.
 */
export function schoolCardFrom(s: ApiSchool, art: Pick<ProfileArt, 'photo' | 'crest'>, _now: Date): SchoolCard {
  const profile = profileHref(s.slug);
  return {
    id: s.id,
    name: s.name,
    verified: true,
    kind: and(s.levels) || 'School',
    place: place(s),
    blurb: s.blurb,
    photo: art.photo,
    crest: art.crest,
    stats: cardStats(s),
    action: 'Apply Now',
    follow: true,
    links: ['View Profile', 'Admissions Info'],
    go: { 'Apply Now': `/learn/apply?school=${s.id}`, 'View Profile': profile, 'Admissions Info': profile },
    featured: s.featured,
  };
}

/** The school's own pictures where it published them, else the stand-ins: its crest, its campus, then its next photo. */
function pictures(s: ApiSchool, x: { apiBase: string; art: ProfileArt }) {
  const photos = s.photos.map((u) => ({ uri: apiLink(u, x.apiBase) }));
  return {
    crest: s.crest ? { uri: apiLink(s.crest, x.apiBase) } : x.art.crest,
    banner: photos[0] ?? x.art.banner,
    photo: photos[1] ?? photos[0] ?? x.art.photo,
    more: photos.slice(1),
  };
}

export function profileFrom(s: ApiSchool, posts: readonly ApiNetPost[], x: { apiBase: string; now: Date; art: ProfileArt }): SchoolProfile {
  const own = posts.filter((p) => p.school?.id === s.id);
  const art = pictures(s, x);
  const images = [...art.more, ...own.flatMap((p) => p.images.map((u) => ({ uri: x.apiBase + u })))];
  const latest = own[0];
  const kind = s.kind || and(s.levels) || 'School';
  return {
    id: s.id,
    following: own.some((p) => p.following),
    slug: s.slug,
    name: s.name,
    verified: true,
    kind,
    place: place(s),
    banner: art.banner,
    crest: art.crest,
    about: {
      title: 'About Our School',
      body: s.blurb,
      chips: [
        { label: and(s.levels), icon: 'building' as const },
        { label: s.stay, icon: 'building' as const },
        { label: and(s.programs), icon: 'people' as const },
      ].filter((c) => c.label),
      photo: art.photo,
    },
    highlights: highlights(s, x.now),
    updates: latest ? [{ title: firstSentence(latest), ago: agoLabel(latest.created_at, x.now), image: latest.images[0] ? { uri: x.apiBase + latest.images[0] } : x.art.photo }] : [],
    // On its own page a post is the school's: it carries its crest, with no button to follow it.
    posts: own.map((p) => {
      const fp = feedPostFrom(p, x.apiBase, x.now);
      return { ...fp, author: { ...fp.author, avatar: art.crest }, follow: false };
    }),
    programs: s.programs.map((title) => ({ title, detail: and(s.curricula) })),
    admissions: admissions(s, x.now),
    jobs: s.vacancies.map((v) => ({ title: v.title, meta: `${v.kind} · ${s.town} · Apply by: ${formatDay(v.closes_on)}` })),
    events: own.filter((p) => p.kind === 'event' && p.due_at).map((p) => ({ ...dayParts(p.due_at as string), title: firstLine(p), detail: p.title ? p.body : '' })),
    gallery: images,
    nav: SPACE_FRAMES.school.nav,
  };
}
