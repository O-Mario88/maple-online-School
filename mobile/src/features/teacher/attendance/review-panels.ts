/**
 * What each item of the attendance page's side menu, and each tab over the register, opens: worked out from the
 * register, the recording and what the class left (audit A98). A panel with nothing in it says why.
 */
import type { RegisterRowView, RegisterView, ReviewView } from './attendance-data';
import { sessionLabel } from './attendance-data';

export type PanelAction = 'play' | 'add-recording' | '/teach/library' | '/teach/class-spaces' | '/teach/calendar';

export interface PanelTable {
  columns: readonly string[];
  rows: readonly (readonly string[])[];
}

export interface ReviewPanel {
  title: string;
  note: string;
  /** A count beside the title. */
  pill?: string;
  tables: readonly PanelTable[];
  /** Said under the tables, or instead of them. */
  says?: string;
  action?: { label: string; does: PanelAction };
}

export const NO_RECORDING = 'There is no recording of this class yet. It appears here when Teams has finished it, or when you add one.';
export const ADD_RECORDING = { label: 'Add a recording', does: 'add-recording' } as const;

/** The panels and tabs that need what the class left; the rest are drawn from the register alone. */
export const NEEDS_REVIEW: readonly string[] = ['Class Overview', 'Student Feedback', 'Quiz Results', 'Chat & Questions', 'Resources Shared', 'Class Analytics', 'Participation Details', 'Notes & Follow-up'];

const counted = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const NAMED = 5;

/** "Diana Auma and Una Atim", "A, B, C, D, E and 3 more". */
export function names(list: readonly string[]): string {
  const shown = list.length > NAMED + 1 ? [...list.slice(0, NAMED), `${list.length - NAMED} more`] : list;
  return shown.length < 2 ? (shown[0] ?? '') : `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
}

/** Minutes in the room, from the register's own words for them ("1h 01m", "38m"). */
export function minutesIn(duration: string): number {
  const [, hours = '0', minutes = '0'] = /^(?:(\d+)h )?(\d+)m$/.exec(duration) ?? [];
  return Number(hours) * 60 + Number(minutes);
}

const came = (r: RegisterRowView) => r.status !== 'Absent' && r.status !== 'Excused';
const share = (n: number, of: number) => (of > 0 ? Math.round((n / of) * 100) : 0);
const mean = (list: readonly number[]) => Math.round(list.reduce((a, b) => a + b, 0) / list.length);
const answeredBy = (review: ReviewView, learner: string) => review.questions.filter((q) => q.answers.some((a) => a.learner === learner)).length;

interface Inputs {
  r: RegisterView;
  rows: readonly RegisterRowView[];
  review: ReviewView;
  recorded: boolean;
}

function overview({ r, rows, review, recorded }: Inputs): ReviewPanel {
  return {
    title: 'Class Overview',
    note: 'The class at a glance',
    tables: [{
      columns: ['About', 'This class'],
      rows: [
        ['Lesson', r.topic.replace('\n', ' ')],
        ['When', `${r.dateLabel}, ${r.timeLabel}`],
        ['Where it stands', r.completed === undefined ? 'Session Completed' : sessionLabel(r)],
        ['Came to class', `${rows.filter(came).length} of ${rows.length}`],
        ['Questions asked', String(review.questions.length)],
        ['Resources shared', String(review.resources.length)],
        ['Recording', recorded ? `Ready, ${r.recordingLength ?? '1:00:00'} long` : 'Not here yet'],
      ],
    }],
  };
}

function recording({ r, recorded }: Inputs): ReviewPanel {
  const title = 'Recording & Chapters';
  const note = 'The class to watch again, part by part';
  if (!recorded) return { title, note, tables: [], says: NO_RECORDING, action: ADD_RECORDING };
  return {
    title,
    note,
    tables: r.chapters.length ? [{ columns: ['Chapter', 'Starts at', 'Length'], rows: r.chapters.map((c) => [c.title.replace('\n', ' '), c.timestamp, c.duration]) }] : [],
    says: r.chapters.length ? undefined : 'This recording has no chapters.',
    action: { label: 'Play the recording', does: 'play' },
  };
}

function feedback({ review }: Inputs): ReviewPanel {
  const tasks = review.questions.filter((q) => q.kind === 'exit');
  return {
    title: 'Student Feedback',
    note: 'What learners wrote at the end of the class',
    tables: tasks.map((q) => ({ columns: [q.question, `${q.answered} answered`], rows: q.answers.map((a) => [a.answer, a.name]) })),
    says: tasks.length ? undefined : 'This class was not given an end task, so learners have written nothing here. Give one before a class closes, and what they write appears here for a day after it.',
  };
}

function quiz({ rows, review }: Inputs): ReviewPanel {
  const votes = review.questions.filter((q) => q.kind === 'vote');
  const panel = { title: 'Quiz Results', note: 'What the class answered during this session' };
  if (!votes.length) return { ...panel, tables: [], says: 'The class was not asked any quiz questions during this session.' };
  // Who answered what is only the class's teacher's to see, so a school's leader is given no names either way.
  const named = votes.every((q) => q.open || q.answers.length === q.answered) && votes.some((q) => !q.open);
  const silent = named ? rows.filter((r) => came(r) && !votes.some((q) => q.answers.some((a) => a.learner === r.id))).map((r) => r.name) : [];
  return {
    ...panel,
    pill: counted(votes.length, 'question'),
    tables: [{
      columns: ['Question', 'Answered', 'Right'],
      rows: votes.map((q) => [q.question, `${q.answered} answered`, q.right === null ? (q.open ? 'Still open' : 'No right answer set') : `${q.right} right`]),
    }],
    says: `${silent.length ? `${names(silent)} did not answer. ` : ''}An answer in a live class is never a mark.`,
  };
}

function chat({ review }: Inputs): ReviewPanel {
  const asked = review.questions.filter((q) => q.kind === 'compare');
  return {
    title: 'Chat & Questions',
    note: 'Problems the class solved in writing',
    pill: asked.length ? counted(asked.length, 'question') : undefined,
    tables: asked.map((q) => ({ columns: [q.question, `${q.answered} answered`], rows: q.answers.map((a) => [a.answer, a.name]) })),
    says: `${asked.length ? '' : 'The class was not given a problem to solve in writing. '}Messages typed in the meeting’s own chat stay in the meeting.`,
  };
}

const KINDS: Readonly<Record<string, string>> = { pdf: 'PDF', video: 'Video', audio: 'Audio', image: 'Picture', link: 'Web link', document: 'Document', presentation: 'Slides', file: 'File' };
const kindWord = (kind: string) => KINDS[kind] ?? (kind ? kind.charAt(0).toUpperCase() + kind.slice(1).replace(/_/g, ' ') : 'File');

const resources = ({ review }: Inputs): ReviewPanel => ({
  title: 'Resources Shared',
  note: 'Files and links given with this class',
  tables: review.resources.length ? [{ columns: ['Resource', 'Kind'], rows: review.resources.map((x) => [x.title, kindWord(x.kind)]) }] : [],
  says: review.resources.length ? undefined : 'Nothing was shared with this class.',
  action: { label: 'Open Library', does: '/teach/library' },
});

function analytics({ rows, review }: Inputs): ReviewPanel {
  const here = rows.filter(came);
  const measured = here.flatMap((r) => (r.engagementPct === null ? [] : [r.engagementPct]));
  const answers = review.questions.reduce((n, q) => n + q.answered, 0);
  const possible = review.questions.length * here.length;
  return {
    title: 'Class Analytics',
    note: 'The whole class, in figures',
    tables: [{
      columns: ['Figure', 'This class'],
      rows: [
        ['Came to class', `${here.length} of ${rows.length} (${share(here.length, rows.length)}%)`],
        ['Came late', String(rows.filter((r) => r.status === 'Late').length)],
        ['Average time in class', here.length ? `${mean(here.map((r) => minutesIn(r.duration)))} minutes` : 'Nobody came'],
        ['Average engagement', measured.length ? `${mean(measured)}%, measured for ${counted(measured.length, 'learner')}` : 'Not measured in this class'],
        ['Questions answered', possible ? `${share(Math.min(answers, possible), possible)}% of those asked` : 'None were asked'],
      ],
    }],
    says: 'These describe one class. They are not marks and do not change what a learner has mastered.',
  };
}

const learners = ({ rows }: Inputs): ReviewPanel => ({
  title: 'Manage Students',
  note: 'The learners in this class',
  pill: counted(rows.length, 'learner'),
  tables: [{ columns: ['Student', 'Class', 'This session'], rows: rows.map((r) => [r.name, r.cohort, r.status]) }],
  says: 'Learners are added to a class or taken out of it in Class Spaces.',
  action: { label: 'Open Class Spaces', does: '/teach/class-spaces' },
});

const settings = ({ r }: Inputs): ReviewPanel => ({
  title: 'Session Settings',
  note: 'How this session was set up',
  tables: [{ columns: ['Setting', 'This session'], rows: [['Class', r.course], ['Lesson', r.topic.replace('\n', ' ')], ['Day', r.dateLabel], ['Time', r.timeLabel]] }],
  says: 'This class has already started, so its time can’t be changed. Plan or change the next one in your schedule.',
  action: { label: 'Open Schedule', does: '/teach/calendar' },
});

function engagement({ rows }: Inputs): ReviewPanel {
  const measured = rows.filter((r) => r.engagementPct !== null).sort((a, b) => (b.engagementPct ?? 0) - (a.engagementPct ?? 0));
  const missing = rows.filter((r) => came(r) && r.engagementPct === null).length;
  return {
    title: 'Engagement Analytics',
    note: 'How much each learner took part, as the meeting room measured it',
    tables: measured.length ? [{ columns: ['Student', 'Level', 'Engagement'], rows: measured.map((r) => [r.name, r.engagementLevel, `${r.engagementPct}%`]) }] : [],
    says: [
      measured.length ? '' : 'The meeting room did not measure engagement in this class.',
      measured.length && missing ? `It was not measured for ${counted(missing, 'learner')} who came.` : '',
      'Engagement is never a mark.',
    ].filter(Boolean).join(' '),
  };
}

const participation = ({ rows, review }: Inputs): ReviewPanel => ({
  title: 'Participation Details',
  note: 'When each learner was in the room, and the questions they answered',
  tables: [{
    columns: ['Student', 'In the room', 'Time', 'Answered'],
    rows: rows.map((r) => [
      r.name,
      came(r) && r.joinTime !== '—' ? `${r.joinTime} to ${r.leaveTime}` : r.status,
      r.duration,
      review.questions.length ? `${answeredBy(review, r.id)} of ${review.questions.length}` : 'None asked',
    ]),
  }],
});

function followUp({ rows, review }: Inputs): ReviewPanel {
  const noted = rows.filter((r) => r.overrideNotes || r.reasonCode);
  const away = rows.filter((r) => r.status === 'Absent' && !r.reasonCode && !r.overrideNotes).map((r) => r.name);
  return {
    title: 'Notes & Follow-up',
    note: 'Why a learner missed the class or part of it, and every change made by hand',
    tables: [
      ...(noted.length ? [{ columns: ['Student', 'Reason', 'Note'], rows: noted.map((r) => [r.name, r.reasonCode ?? '', r.overrideNotes ?? '']) }] : []),
      ...(review.changes.length ? [{ columns: ['Changed by hand', 'To', 'By', 'When'], rows: review.changes.map((c) => [c.learner, c.to, c.by, c.when]) }] : []),
    ],
    says: away.length ? `${names(away)} ${away.length === 1 ? 'was' : 'were'} absent and no reason has been given yet.` : noted.length ? undefined : 'No notes have been written, and nobody was absent without a reason.',
  };
}

const PANELS: Readonly<Record<string, (i: Inputs) => ReviewPanel>> = {
  'Class Overview': overview,
  'Recording & Chapters': recording,
  'Student Feedback': feedback,
  'Quiz Results': quiz,
  'Chat & Questions': chat,
  'Resources Shared': resources,
  'Class Analytics': analytics,
  'Manage Students': learners,
  'Session Settings': settings,
  'Engagement Analytics': engagement,
  'Participation Details': participation,
  'Notes & Follow-up': followUp,
};

/** The panel an item or a tab opens; null for the register itself. */
export const panelFor = (name: string, inputs: Inputs): ReviewPanel | null => PANELS[name]?.(inputs) ?? null;
