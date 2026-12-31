/**
 * School admin › Report Cards in real builds: the Go API's page and card mapped onto the shapes the approved design
 * draws (ReportCardViews): the marks table's rows, the sign-off steps by the design's titles, the recent activity, the
 * term as the design writes it and the report card preview with its signatures, seal and Learning Passport QR code.
 */
import type { CardView } from '@/features/school/admin/ReportCardViews';
import { shortClass, termParts } from '@/features/school/timetable/timetable-data';
import type { components } from '@/lib/api/schema';
import { designWhen, monthDayYear } from '@/lib/format/dates';
import type { IconName } from '@/lib/icons';
import { qrSvg } from '@/lib/school/claim-cards';
import type { MarkRow, MarkStatus } from '@/mock/school-admin';

import type { Tone } from '@/features/portal/tokens';

type Page = components['schemas']['SchoolReportCardsPage'];
type Card = components['schemas']['SchoolReportCard'];
type Signer = components['schemas']['SchoolReportCardSigner'];
export type Step = Page['signoffs'][number]['step'];

const NONE = '—';
const STATUS: Readonly<Record<Page['learners'][number]['status'], MarkStatus>> = { submitted: 'Submitted', needs_review: 'Needs Review', pending: 'Pending' };

/** The design's Moderation & Approval titles, in signing order. */
export const STEP_TITLE: Readonly<Record<Step, string>> = {
  moderation: 'Subject Moderation',
  class_teacher: 'Class Teacher Approval',
  head_teacher: 'Head Teacher Approval',
};

export const stepOf = (title: string): Step | undefined => (Object.keys(STEP_TITLE) as Step[]).find((s) => STEP_TITLE[s] === title);

export function marksFromApi(learners: Page['learners'], className: string): MarkRow[] {
  const cls = shortClass(className);
  return learners.map((l, i) => ({ n: i + 1, name: l.name, adm: l.admission || NONE, cls, marks: l.mark, grade: l.grade || NONE, status: STATUS[l.status] }));
}

export const doneFromSignoffs = (signoffs: Page['signoffs']): string[] => signoffs.map((s) => STEP_TITLE[s.step]);

const KIND: Readonly<Record<Page['activity'][number]['kind'], { icon: IconName; tone: Tone }>> = {
  marks: { icon: 'check', tone: 'green' },
  moderation: { icon: 'check', tone: 'green' },
  signoff: { icon: 'check', tone: 'green' },
  publish: { icon: 'megaphone', tone: 'purple' },
};

export function activityFromApi(activity: Page['activity'], now: Date = new Date()) {
  return activity.map((a) => ({ title: a.title, when: designWhen(a.at, now), ...KIND[a.kind] }));
}

/** "Term 3 2026" → "Term 3, 2026", as the design names a term. */
export function termLabel(term: { name: string; start: string; year?: number } | null | undefined): string {
  if (!term) return '';
  const { term: name, year } = termParts(term);
  return `${name}, ${year}`;
}

/** What the card's QR code opens: Maple's check on the site, or the bare ID where Maple has no site address. */
export function verifyLink(path: string, id: string, origin: string): string {
  const site = origin.replace(/\/+$/, '');
  return site && path ? `${site}${path}` : id;
}

const picture = (url: string, absolute: (u: string) => string) => (url ? { uri: absolute(url) } : undefined);
const signer = (s: Signer, absolute: (u: string) => string) => ({ name: s.name, date: s.date ? monthDayYear(`${s.date}T12:00:00Z`) : '', sig: picture(s.signature, absolute) });
const svgUri = (svg: string) => `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;

/** The report card as the design's preview lays it out. A card not yet published has no ID or QR code. */
export function cardView(card: Card, { absolute, origin }: { absolute: (u: string) => string; origin: string }): CardView {
  const issued = card.published && card.verification !== '';
  return {
    school: card.school,
    title: card.title,
    year: `ACADEMIC YEAR ${card.year}`,
    info: [
      ['Student Name:', card.learner.name],
      ['Admission No:', card.learner.admission || NONE],
      ['Class:', card.class],
      ['Term:', termLabel({ name: card.term, start: '', year: card.year })],
    ],
    rows: card.subjects.map((s) => [s.name, String(s.mark), s.grade, s.comment]),
    average: [card.subjects.length ? String(card.average) : NONE, card.grade || NONE],
    position: card.position ? `${card.position} / ${card.size}` : NONE,
    comment: card.comment,
    teacher: signer(card.teacher, absolute),
    head: signer(card.head, absolute),
    seal: picture(card.seal, absolute),
    qr: issued ? { uri: svgUri(qrSvg(verifyLink(card.verify_path, card.verification, origin))) } : undefined,
    verification: issued ? card.verification : card.published ? 'None: published before Maple signed report cards' : 'Issued when the card is published',
  };
}

/** The page's fixed wording, as the approved design writes it. */
export const STEPS = [
  { title: 'Marks Entry', body: 'Collect and review marks' },
  { title: 'Moderation', body: 'Apply school moderation' },
  { title: 'Approval', body: 'Head teacher approval' },
  { title: 'Publish', body: 'Issue to parents' },
];
export const TABS = ['Marks Entry', 'Moderation', 'Approval', 'Publish', 'Learning Passport'];
export const MODERATION: { title: string; body: string; status: string; tone: Tone; icon: IconName; iconTone: Tone }[] = [
  { title: STEP_TITLE.moderation, body: 'Adjust marks and add remarks', status: 'In Progress', tone: 'blue', icon: 'alert', iconTone: 'orange' },
  { title: STEP_TITLE.class_teacher, body: 'Confirm all marks', status: 'Pending', tone: 'orange', icon: 'alert', iconTone: 'orange' },
  { title: STEP_TITLE.head_teacher, body: 'Final review and sign-off', status: 'Pending', tone: 'orange', icon: 'alert', iconTone: 'orange' },
];
export const PUBLISH: { title: string; body: string; icon: IconName }[] = [
  { title: 'Generate Report Cards', body: 'Create PDF reports for all students', icon: 'doc' },
  { title: 'Maple Learning Passport', body: 'Issue cryptographically signed transcripts', icon: 'shield' },
  { title: 'Notify Parents', body: 'Send via app, email or SMS', icon: 'bell' },
];
