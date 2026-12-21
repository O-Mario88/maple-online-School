/**
 * Maple Command › Centre verification (Edwin's School Connect mockup 19): the examination centres, yearly results and
 * public profiles schools have sent, from GET /api/v1/command/centre-verification/, drawn as one page for all three.
 * Nothing is called valid before someone at Maple has checked it. The design build draws the sample
 * (mock/command-center/centre-verification.ts).
 */
import { sizeLabel } from '@/features/learner/exams/apply/documentsStep';
import { type Pic, picture } from '@/features/learner/exams/examHome';
import type { Tone } from '@/features/portal/tokens';
import type { components } from '@/lib/api/schema';
import { dayMonthYear, MONTH_SHORT, timeOfDay } from '@/lib/format/dates';
import type { IconName } from '@/lib/icons';

type Schemas = components['schemas'];
type Shot = string | number | null;
type ApiContent = Schemas['ProspectusContent'];

/** A document as the API sends it; the design build draws the picture bundled with it. */
export type DocumentInput = Schemas['CentreToVerify']['documents'][number] & { picture?: Pic };
export type CentreInput = Omit<Schemas['CentreToVerify'], 'documents'> & { documents: DocumentInput[] };
export type ResultsInput = Schemas['ResultsToVerify'];
interface Content extends Omit<ApiContent, 'cover_url' | 'projects' | 'facilities'> {
  cover_url: Shot;
  projects: (Omit<ApiContent['projects'][number], 'photo_url'> & { photo_url: Shot })[];
  facilities: (Omit<ApiContent['facilities'][number], 'photo_url'> & { photo_url: Shot })[];
}
export type ProfileInput = Omit<Schemas['ProfileToVerify'], 'content' | 'shown'> & { content: Content; shown: Content };

export interface VerificationInput extends Omit<Schemas['CentreVerification'], 'centres' | 'results' | 'profiles'> {
  centres: CentreInput[];
  results: ResultsInput[];
  profiles: ProfileInput[];
}

export type Tab = 'centres' | 'results' | 'profiles';

export interface Badge {
  readonly label: string;
  readonly tone: Tone;
  readonly icon?: IconName;
}

export interface Line {
  readonly text: string;
  readonly icon?: IconName;
}

export interface Row {
  readonly label: string;
  readonly lines: readonly Line[];
  /** A tick after the value: someone at Maple has read it on the evidence. */
  readonly checked?: boolean;
}

export interface Box {
  readonly icon: IconName;
  readonly label: string;
  readonly value: string;
  readonly pill?: Badge;
}

export interface Evidence {
  readonly key: string;
  readonly name: string;
  readonly line: string;
  readonly kind: 'picture' | 'pdf' | 'file';
  /** Where the API keeps it; empty in the design build. */
  readonly url: string;
  /** The picture itself, when it is bundled with the design. */
  readonly picture?: Pic;
  readonly pill?: Badge;
}

export interface Step {
  readonly title: string;
  readonly line: string;
  readonly state: 'done' | 'now' | 'back';
}

export interface Change {
  readonly label: string;
  /** What the profile shows now; empty when a list says what was added and removed. */
  readonly was: string;
  readonly now: string;
}

export interface Item {
  readonly tab: Tab;
  readonly id: number;
  readonly title: string;
  readonly subtitle: string;
  readonly status: Badge;
  readonly school: string;
  readonly chip: string;
  readonly facts: readonly Required<Line>[];
  readonly boxes: readonly Box[];
  readonly columns: readonly [readonly Row[], readonly Row[]];
  readonly about: { readonly title: string; readonly text: string };
  readonly changes?: readonly Change[];
  readonly evidence: readonly Evidence[];
  readonly steps: readonly Step[];
  readonly primary: { readonly act: 'check' | 'approve'; readonly label: string };
  /** When it was sent, so a newer version isn't approved unread. */
  readonly sentAt: string;
  /** The documents a correction can ask for again. */
  readonly documents: readonly { readonly id: number; readonly label: string }[];
  readonly certificate: Certificate;
}

export interface Certificate {
  readonly board_ref: string;
  readonly valid_from: string;
  readonly valid_until: string;
}

export interface VerificationPage {
  readonly tabs: readonly { readonly key: Tab; readonly label: string; readonly icon: IconName; readonly none: string }[];
  readonly counts: Readonly<Record<Tab, number>>;
  readonly lists: Readonly<Record<Tab, readonly Item[]>>;
}

const VALID: Badge = { label: 'Valid', tone: 'green', icon: 'tick' };
const TO_CHECK: Badge = { label: 'To check', tone: 'orange', icon: 'clock' };
const TO_REPLACE: Badge = { label: 'To replace', tone: 'red', icon: 'alert' };
const NEW: Badge = { label: 'New', tone: 'blue' };
const IN_REVIEW: Badge = { label: 'In review', tone: 'green', icon: 'tick' };
const WAITING: Badge = { label: 'New', tone: 'blue', icon: 'clock' };
const ROLES: Readonly<Record<string, string>> = { registrar: 'Registrar', headteacher: 'Headteacher', principal: 'Principal', deputy: 'Deputy headteacher', dos: 'Director of studies' };
const NO_CERTIFICATE: Certificate = { board_ref: '', valid_from: '', valid_until: '' };
const UPPER = ['O-Level', 'A-Level', 'Secondary'];

const some = (n: number) => n.toLocaleString('en-US');
const when = (iso: string) => `${dayMonthYear(iso)}, ${timeOfDay(iso)}`;
const day = (ymd: string) => dayMonthYear(`${ymd}T09:00:00Z`);
const row = (label: string, ...lines: (string | Line | null)[]): Row => ({ label, lines: lines.flatMap((l) => (l === null || l === '' ? [] : [typeof l === 'string' ? { text: l } : l])) });
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function schoolType(s: CentreInput['school']): string {
  if (s.type) return s.type.charAt(0) + s.type.slice(1).toLowerCase();
  if (s.levels.some((l) => UPPER.includes(l))) return 'Secondary school';
  return s.levels.length > 0 ? 'Primary school' : 'School';
}

function schoolFacts(s: CentreInput['school']): Required<Line>[] {
  return [
    { icon: 'cap', text: schoolType(s) },
    { icon: 'pin', text: [...new Set([s.town, s.district, s.country].filter(Boolean))].join(', ') },
    ...(s.ownership ? [{ icon: 'school' as const, text: s.ownership }] : []),
  ];
}

function sentBy(x: { sent: CentreInput['sent'] }): Line {
  const role = ROLES[x.sent.role] ?? '';
  return { icon: 'user', text: x.sent.by ? `${x.sent.by}${role ? ` (${role})` : ''}` : 'Not recorded' };
}

const contact = (s: CentreInput['school']): Row => row('Contact', s.phone ? { icon: 'phone', text: s.phone } : null, s.email ? { icon: 'mail', text: s.email } : null);

/** What was asked the last time, before this submission's own steps. */
function submitted(x: { sent: CentreInput['sent']; rounds: CentreInput['rounds'] }): Step[] {
  const [last] = x.rounds;
  const before: Step[] = last?.status === 'returned' ? [{ title: 'Correction requested', line: `${when(last.decided_at)} · ${last.note}`, state: 'back' }] : [];
  return [...before, { title: before.length > 0 ? 'Sent again' : 'Application submitted', line: `${when(x.sent.at)}${x.sent.by ? ` · by ${x.sent.by}` : ''}`, state: 'done' }];
}

const again = (x: { rounds: CentreInput['rounds'] }) => (x.rounds[0]?.status === 'returned' ? 'Sent again' : 'New submission');
const DECISION: Step = { title: 'Awaiting final decision', line: 'In review · by Maple', state: 'now' };

function evidenceKind(type: string): Evidence['kind'] {
  if (type.startsWith('image/')) return 'picture';
  return type === 'application/pdf' ? 'pdf' : 'file';
}

const KIND_NAMES: Readonly<Record<string, string>> = { 'application/pdf': 'PDF', 'image/png': 'PNG', 'image/jpeg': 'JPG', 'application/zip': 'ZIP' };
const fileLine = (f: { content_type: string; size_bytes: number }, label: string) => `${KIND_NAMES[f.content_type] ?? 'File'} · ${sizeLabel(f.size_bytes)} · ${label}`;

/** "May 2027", or "Oct – Nov 2027" when the papers run over two months. */
function session(from: string | null, until: string | null, year: number): string {
  if (!from) return String(year);
  const month = (ymd: string) => MONTH_SHORT[Number(ymd.slice(5, 7)) - 1];
  const last = until && until.slice(0, 7) !== from.slice(0, 7) ? ` – ${month(until)}` : '';
  return `${month(from)}${last} ${(until ?? from).slice(0, 4)}`;
}

const DOCUMENT_PILL = { pending: TO_CHECK, accepted: VALID, rejected: TO_REPLACE } as const;

function adaptCentre(c: CentreInput): Item {
  const certified = !!c.certificate && !!c.checked;
  const annexes = c.venues.filter((v) => v.kind === 'annex');
  const sitting = annexes.length > 0 ? annexes : c.venues;
  const exam = `${c.exam} ${c.year}`;
  const names = sitting.map((v) => `${v.name} (${v.code})`).join(' and ');
  const about = [
    `This application asks Maple to verify ${c.school.name}${c.centre_number ? ` (${c.centre_number})` : ''}${annexes.length > 0 ? ` and its sitting centre${annexes.length > 1 ? 's' : ''}, ${names},` : ''} for ${exam}.`,
    c.external ? 'It takes external candidates.' : '',
    c.inspection_at ? `The school proposes ${when(c.inspection_at)} for its inspection.` : '',
  ];
  return {
    tab: 'centres',
    id: c.id,
    title: `${c.school.country} ${c.board} application`.trim(),
    subtitle: `Centre verification · ${again(c)}`,
    status: c.checked ? IN_REVIEW : WAITING,
    school: c.school.name,
    chip: c.centre_number,
    facts: schoolFacts(c.school),
    boxes: sitting.map((v) => ({ icon: 'school', label: 'Sitting centre', value: `${v.code} · ${v.name}`, pill: certified ? VALID : TO_CHECK })),
    columns: [
      [
        row(`${c.board} application No.`, c.certificate?.ref || 'Read from the certificate'),
        row('Centre code (applicant)', c.centre_number || 'Not given'),
        row('Sitting centre code', sitting.map((v) => v.code).join(', ')),
        row('Exam sessions', `${c.exam} ${session(c.starts_on, c.ends_on, c.year)}`),
      ],
      [
        row('Application date', dayMonthYear(c.sent.at)),
        { ...row('Validity period', c.certificate ? `${day(c.certificate.valid_from)} – ${day(c.certificate.valid_until)}` : 'Read from the certificate'), checked: certified },
        row('Submitted by', sentBy(c)),
        contact(c.school),
      ],
    ],
    about: { title: 'About the centre', text: about.filter(Boolean).join(' ') },
    evidence: c.documents.map((d) => ({ key: String(d.id), name: d.file_name, line: fileLine(d, d.label), kind: evidenceKind(d.content_type), url: d.url, picture: d.picture, pill: DOCUMENT_PILL[d.status] })),
    steps: [
      ...submitted(c),
      ...(c.checked
        ? [{ title: 'Initial check completed', line: `${when(c.checked.at)} · Documents complete and legible`, state: 'done' as const }, DECISION]
        : [{ title: 'Awaiting initial check', line: 'Read the documents and the certificate', state: 'now' as const }]),
    ],
    primary: c.checked ? { act: 'approve', label: 'Approve' } : { act: 'check', label: 'Complete initial check' },
    sentAt: c.sent.at,
    documents: c.documents.map((d) => ({ id: d.id, label: d.label })),
    certificate: c.certificate ? { board_ref: c.certificate.ref, valid_from: c.certificate.valid_from, valid_until: c.certificate.valid_until } : NO_CERTIFICATE,
  };
}

function rateChange(now: number, before: number | null, year: number): Badge | undefined {
  if (before === null) return undefined;
  const d = now - before;
  if (d === 0) return { label: `Same as ${year - 1}`, tone: 'grey' };
  return { label: `${d > 0 ? '+' : '−'}${plural(Math.abs(d), 'point', 'points')} on ${year - 1}`, tone: d > 0 ? 'green' : 'orange' };
}

function adaptResults(r: ResultsInput): Item {
  const sitting = `${r.exam} ${r.year}`;
  const grades = r.distinctions === null ? 'Not given' : `${some(r.distinctions)} distinctions, ${some(r.credits ?? 0)} credits, ${some(r.passes ?? 0)} passes`;
  return {
    tab: 'results',
    id: r.id,
    title: `${sitting} results`,
    subtitle: `Results verification · ${again(r)}`,
    status: WAITING,
    school: r.school.name,
    chip: '',
    facts: schoolFacts(r.school),
    boxes: [{ icon: 'chart', label: 'Pass rate', value: `${r.pass_rate}%${r.candidates === null ? '' : ` of ${some(r.candidates)} candidates`}`, pill: rateChange(r.pass_rate, r.pass_rate_before, r.year) }],
    columns: [
      [row('Examination', [sitting, r.level].filter(Boolean).join(' · ')), row('Grades', grades), row('Mean grade', r.mean_grade || 'Not given'), row('Went on to study', r.transition_pct === null ? 'Not given' : `${r.transition_pct}%`)],
      [row('Date sent', dayMonthYear(r.sent.at)), row('Source', r.source), row('Submitted by', sentBy(r)), contact(r.school)],
    ],
    about: { title: 'About these results', text: `Approving adds ${sitting} to ${r.school.name}’s public profile as results verified by Maple. Check every figure against the evidence first.` },
    evidence: [{ key: 'evidence', name: r.evidence.file_name || `${sitting} results`, line: fileLine(r.evidence, 'Official results'), kind: evidenceKind(r.evidence.content_type), url: r.evidence.url, pill: TO_CHECK }],
    steps: [...submitted(r), DECISION],
    primary: { act: 'approve', label: 'Approve' },
    sentAt: r.sent.at,
    documents: [],
    certificate: NO_CERTIFICATE,
  };
}

/** "Added: Coding. Removed: Debate", or nothing when the lists hold the same. */
function listChange(was: readonly string[], now: readonly string[], changed: readonly string[] = []): string {
  const added = now.filter((x) => !was.includes(x));
  const removed = was.filter((x) => !now.includes(x));
  const parts: [string, readonly string[]][] = [
    ['Added', added],
    ['Changed', changed],
    ['Removed', removed],
  ];
  return parts.flatMap(([label, list]) => (list.length > 0 ? [`${label}: ${list.join(', ')}`] : [])).join('. ');
}

/** The names of things in both lists whose own details differ, links aside. */
function edited<T extends { title: string }>(was: readonly T[], now: readonly T[], key: (x: T) => string): string[] {
  return now.filter((x) => was.some((w) => w.title === x.title && key(w) !== key(x))).map((x) => x.title);
}

const titles = (list: readonly { title: string }[]) => list.map((x) => x.title);

function changesOf(was: Content, now: Content): Change[] {
  const text = (label: string, a: string, b: string): Change[] => (a === b ? [] : [{ label, was: a || 'Nothing', now: b || 'Nothing' }]);
  const count = (n: number) => (n > 0 ? some(n) : '');
  const list = (label: string, change: string): Change[] => (change ? [{ label, was: '', now: change }] : []);
  return [
    ...text('Name', was.name, now.name),
    ...text('Tagline', was.tagline, now.tagline),
    ...text('About', was.about, now.about),
    ...list('Cover', was.cover === now.cover ? '' : now.cover ? 'A new picture' : 'Taken off'),
    ...text('Students', count(was.students), count(now.students)),
    ...text('Teaching staff', count(was.staff), count(now.staff)),
    ...list('Projects', listChange(titles(was.projects), titles(now.projects), edited(was.projects, now.projects, (p) => [p.area, p.class_label, p.photo, p.published].join('|')))),
    ...list('Files', listChange(titles(was.resources), titles(now.resources), edited(was.resources, now.resources, (r) => [r.media, r.file_name].join('|')))),
    ...list('Facilities', listChange(titles(was.facilities), titles(now.facilities), edited(was.facilities, now.facilities, (f) => [f.photo, f.available].join('|')))),
    ...list('Sports', listChange(was.sports, now.sports)),
    ...list('Clubs', listChange(was.clubs, now.clubs)),
  ];
}

/** The pictures and files the profile doesn't show yet. */
function newEvidence(p: ProfileInput): Evidence[] {
  const { content: now, shown: was } = p;
  const known = new Set([was.cover, ...was.projects.map((x) => x.photo), ...was.facilities.map((x) => x.photo)]);
  const shot = (key: string, name: string, line: string, ref: string, link: Shot): Evidence[] => {
    if (!ref || known.has(ref) || link === null) return [];
    const at = typeof link === 'string' ? { url: link } : { url: '', picture: picture(link, '') };
    return [{ key, name, line: `Picture · ${line}`, kind: 'picture', ...at, pill: NEW }];
  };
  const files = now.resources.filter((r) => !was.resources.some((w) => w.media === r.media));
  return [
    ...shot('cover', 'Cover picture', 'Top of the profile', now.cover, now.cover_url),
    ...now.projects.flatMap((x) => shot(`project ${x.title}`, x.title, 'Project', x.photo, x.photo_url)),
    ...now.facilities.flatMap((x) => shot(`facility ${x.title}`, x.title, 'Facility', x.photo, x.photo_url)),
    ...files.map((r) => ({ key: `file ${r.title}`, name: r.file_name, line: fileLine(r, r.title), kind: evidenceKind(r.content_type), url: r.url, pill: NEW })),
  ];
}

function adaptProfile(p: ProfileInput): Item {
  const changes = changesOf(p.shown, p.content);
  return {
    tab: 'profiles',
    id: p.id,
    title: 'School profile',
    subtitle: `Public profile · ${again(p)}`,
    status: WAITING,
    school: p.school.name,
    chip: '',
    facts: schoolFacts(p.school),
    boxes: [{ icon: 'edit', label: 'What the school changed', value: changes.map((c) => c.label).join(', ') || 'Nothing', pill: { label: plural(changes.length, 'change', 'changes'), tone: 'blue' } }],
    columns: [
      [row('Date sent', dayMonthYear(p.sent.at)), row('Submitted by', sentBy(p))],
      [contact(p.school)],
    ],
    about: { title: 'What the profile will say', text: '' },
    changes,
    evidence: newEvidence(p),
    steps: [...submitted(p), DECISION],
    primary: { act: 'approve', label: 'Approve' },
    sentAt: p.sent.at,
    documents: [],
    certificate: NO_CERTIFICATE,
  };
}

export function adaptVerification(x: VerificationInput): VerificationPage {
  return {
    tabs: [
      { key: 'centres', label: `Centres (${x.counts.centres})`, icon: 'school', none: 'No centres are waiting for Maple.' },
      { key: 'results', label: `Results (${x.counts.results})`, icon: 'chart', none: 'No results are waiting for Maple.' },
      { key: 'profiles', label: `School profiles (${x.counts.profiles})`, icon: 'user', none: 'No school profiles are waiting for Maple.' },
    ],
    counts: x.counts,
    lists: { centres: x.centres.map(adaptCentre), results: x.results.map(adaptResults), profiles: x.profiles.map(adaptProfile) },
  };
}

/** What is being read: its id, and where it stood in the queue. */
export interface Picked {
  readonly id: number;
  readonly at: number;
}

/** Where the item being read now stands; once it is decided, the one that took its place. */
export function pickAt(list: readonly { id: number }[], picked: Picked): number {
  const found = list.findIndex((x) => x.id === picked.id);
  return found >= 0 ? found : Math.min(picked.at, list.length - 1);
}

/** The certificate's details ready to send, or what is missing. */
export function checkCertificate(c: Certificate): Certificate | string {
  const board_ref = c.board_ref.trim();
  if (!board_ref) return 'Give the application number as the certificate has it.';
  if (!c.valid_from || !c.valid_until || c.valid_until <= c.valid_from) return 'Give the first and last day the certificate is valid.';
  return { ...c, board_ref };
}

export interface Correction {
  readonly note: string;
  readonly documents: readonly number[];
}

export function checkCorrection(c: Correction): Correction | string {
  const note = c.note.trim();
  return note ? { ...c, note } : 'Say what the school should put right.';
}
