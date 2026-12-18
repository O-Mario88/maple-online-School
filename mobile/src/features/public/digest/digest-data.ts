/**
 * The family digest (/p/digest/<token>) in the shape its design draws (DigestHero, DigestCards). The sample build
 * passes mock/public.ts's parentDigest; a real build GET /api/v1/digests/{token}/. The API's week is the child's
 * register, the work a teacher assessed and what they wrote, a teacher's voice note to the family and photos of the
 * child's classes, the learning outcomes a teacher assessed at Demonstrating (the key skills the Skill Tree counts as
 * mastered), their term marks and their newest invoice. What it has none of is left out, not faked.
 */
import type { Picture } from '@/components/picture';
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';
import type { MockData } from '@/mock';
import { Maple } from '@/constants/maple';
import { Palette } from '@/constants/palette';

type Sample = MockData['publicPages']['parentDigest'];
type Api = components['schemas']['Digest'];

export type DayMark = 'present' | 'late' | 'absent' | '';

export interface DigestView {
  heroPhoto: Picture | null;
  week: string;
  validUntil: string;
  child: { name: string; level: string; school: string; photo: Picture | null };
  stats: readonly { value: string; label: string; icon: IconName; tint: string }[];
  quote: { text: string; by: string } | null;
  attendance: readonly { day: string; date: string; mark: DayMark }[];
  /** The skills card: the sample's competencies, or the work a teacher assessed this week. */
  skills: { title: string; items: readonly { title: string; detail: string; icon: IconName; tint: string; badge: string }[] };
  /** The teacher's voice note; a real one carries a link to its recording, the sample's plays on a clock. */
  voice: { teacher: string; role: string; photo: Picture | null; seconds: number; transcript: string; audio?: string } | null;
  /** A subject's score is a fraction, or null when only the subject is known. */
  subjects: readonly { name: string; score: number | null; tint: string; icon: IconName }[];
  highlights: readonly { caption: string; photo: Picture }[];
  fees: { term: string; currency: string; total: number; paid: number } | null;
  /** Where Pay Now and View Invoice go. */
  payHref: string;
  invoiceHref: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
/** The school day's clock (East Africa Time, no daylight saving). */
const EAT_OFFSET_MS = 3 * 60 * 60 * 1000;
const NOON = 12;
const SIGN_IN = '/sign-in';

/** The sample's pay link, for the design build's Pay Now. */
const SAMPLE_PAY = '/pay/eyJpbnZvaWNlIjoiSU5WLTIwMjYtMDA0OTIiLCJleHAiOjE3OTQ4NjI3NDAwMDB9.demo-signature';

export function digestFromSample(d: Sample): DigestView {
  return {
    heroPhoto: d.heroPhoto,
    week: d.week,
    validUntil: d.validUntil,
    child: { ...d.child },
    stats: d.stats,
    quote: d.quote,
    attendance: d.attendance.map((a) => ({ day: a.day, date: a.date, mark: a.present ? 'present' : 'absent' })),
    skills: { title: 'Competencies Mastered', items: d.competencies.map((c) => ({ ...c, badge: 'Mastered' })) },
    voice: d.voice,
    subjects: d.subjects,
    highlights: d.highlights,
    fees: { term: d.fees.term, currency: 'UGX', total: d.fees.totalUGX, paid: d.fees.paidUGX },
    payHref: SAMPLE_PAY,
    invoiceHref: '/pay',
  };
}

/** A calendar date (YYYY-MM-DD) read at noon UTC, so its day never shifts with the device's zone. */
const dateOf = (iso: string) => new Date(`${iso}T${NOON}:00:00Z`);
const dayMonth = (d: Date) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;

/** "Week of 7 – 11 Dec 2026", or across months "Week of 30 Nov – 4 Dec 2026". */
export function weekLabel(monday: string): string {
  const from = dateOf(monday);
  const to = new Date(from.getTime() + (DAY_NAMES.length - 1) * DAY_MS);
  const start = from.getUTCMonth() === to.getUTCMonth() ? String(from.getUTCDate()) : dayMonth(from);
  return `Week of ${start} – ${dayMonth(to)} ${to.getUTCFullYear()}`;
}

/** "Tue, 22 Dec 2026 · 7:30 PM", in East Africa Time. */
export function validUntilLabel(at: string): string {
  const d = new Date(new Date(at).getTime() + EAT_OFFSET_MS);
  const h = d.getUTCHours();
  const clock = `${h % NOON || NOON}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < NOON ? 'AM' : 'PM'}`;
  return `${WEEKDAYS[d.getUTCDay()]}, ${dayMonth(d)} ${d.getUTCFullYear()} · ${clock}`;
}

const MS_PER_SECOND = 1000;
const PERCENT = 100;

/** How a subject is drawn: its icon and colour, as the design draws its subjects. */
export function subjectLook(name: string): { icon: IconName; tint: string } {
  const n = name.toLowerCase();
  if (n.includes('math')) return { icon: 'chart', tint: Maple.blue };
  if (n.includes('english') || n.includes('literature')) return { icon: 'book', tint: Maple.blue };
  if (/science|biology|chemistry|physics/.test(n)) return { icon: 'sparkle', tint: Maple.successText };
  if (/social|geography|history/.test(n)) return { icon: 'globe', tint: Palette.orange500b };
  return { icon: 'book', tint: Maple.blue };
}

/** A person's initials, for one with no photo: "Daniel Okello" reads "DO", "Ms. Achieng" reads "A". */
export function initialsOf(name: string): string {
  const words = name.split(/\s+/).filter((w) => w && !/^(mr|mrs|ms|miss|dr)\.?$/i.test(w));
  return words
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
}

/** Each subject once, as the learner may take it in more than one class. */
const subjectNames = (api: Api) => [...new Set(api.subjects)];

const isMark = (s: string): s is DayMark => s === 'present' || s === 'late' || s === 'absent' || s === '';

function statsOf(api: Api): DigestView['stats'] {
  const marked = api.days.filter((d) => d.status !== '').length;
  const attended = api.days.filter((d) => d.status === 'present' || d.status === 'late').length;
  return [
    { value: marked ? `${attended}/${marked}` : '–', label: 'Days Attended', icon: 'check', tint: Maple.successText },
    api.competencies.length
      ? { value: String(api.competencies.length), label: 'Competencies Mastered', icon: 'sparkle', tint: Maple.warning }
      : { value: String(api.assessed.length), label: 'Work Assessed', icon: 'sparkle', tint: Maple.warning },
    { value: String(subjectNames(api).length), label: 'Subjects Active', icon: 'star', tint: Maple.warning },
  ];
}

/** The skills card: the outcomes the child demonstrated, or before any the work a teacher assessed this week. */
function skillsOf(api: Api): DigestView['skills'] {
  if (api.competencies.length) {
    return {
      title: 'Competencies Mastered',
      items: api.competencies.map((c) => ({ title: c.title, detail: c.topic, ...subjectLook(c.subject), badge: 'Mastered' })),
    };
  }
  return {
    title: 'Assessed This Week',
    items: api.assessed.map((w) => ({ title: w.title, detail: w.subject_name, icon: 'check', tint: Maple.blue, badge: 'Assessed' })),
  };
}

/** Each subject with its term mark where the child has one; with no marks, the subjects alone. */
function subjectsOf(api: Api): DigestView['subjects'] {
  if (api.marks.length) return api.marks.map((m) => ({ name: m.subject, score: m.score / PERCENT, ...subjectLook(m.subject) }));
  return subjectNames(api).map((name) => ({ name, score: null, tint: Maple.blue, icon: 'book' }));
}

function voiceOf(api: Api, base: string): DigestView['voice'] {
  const v = api.voice;
  if (!v) return null;
  return {
    teacher: v.teacher,
    role: v.role,
    photo: v.teacher_photo ? { uri: `${base}${v.teacher_photo}` } : null,
    seconds: Math.max(1, Math.round(v.duration_ms / MS_PER_SECOND)),
    transcript: v.transcript,
    audio: `${base}${v.audio}`,
  };
}

export function digestFromApi(api: Api, base: string): DigestView {
  const newest = api.feedback[0];
  return {
    heroPhoto: { uri: `${base}/api/v1/site/assets/digest/hero.jpg` },
    week: weekLabel(api.week_start),
    validUntil: validUntilLabel(api.expires_at),
    child: { name: api.learner.name, level: api.levels.join(', '), school: api.schools.join(', '), photo: api.learner_photo ? { uri: `${base}${api.learner_photo}` } : null },
    stats: statsOf(api),
    quote: newest ? { text: newest.feedback, by: `${newest.by}, on ${newest.title}` } : null,
    attendance: api.days.map((d, i) => {
      const date = dateOf(d.date);
      return { day: DAY_NAMES[i] ?? WEEKDAYS[date.getUTCDay()], date: `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`, mark: isMark(d.status) ? d.status : '' };
    }),
    skills: skillsOf(api),
    voice: voiceOf(api, base),
    subjects: subjectsOf(api),
    highlights: api.photos.map((p) => ({ caption: p.caption, photo: { uri: `${base}${p.photo}` } })),
    fees: api.fees
      ? {
          term: api.fees.term || api.fees.invoice,
          currency: api.fees.currency,
          total: api.fees.total_minor,
          paid: api.fees.paid_minor + api.fees.credited_minor,
        }
      : null,
    payHref: SIGN_IN,
    invoiceHref: SIGN_IN,
  };
}
