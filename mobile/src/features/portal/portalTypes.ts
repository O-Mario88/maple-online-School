import type { Picture } from '@/components/picture';
import type { IconName } from '@/lib/icons';

export type SubjectTone = 'blue' | 'red' | 'orange' | 'purple' | 'green';

export interface NavItem {
  label: string;
  icon: IconName;
  href: string;
}

export interface PortalChild {
  id: string;
  name: string;
  level: string;
  school: string;
  avatar: Picture;
}

export interface ParentMe {
  name: string;
  mode: string;
  avatar: Picture;
  notifications: number;
  unreadMessages: number;
}

export interface SubjectScore {
  subject: string;
  score: number;
  /** The change since the term before; null when there is nothing to compare with. */
  delta: number | null;
  tone: SubjectTone;
  icon: IconName;
}

export interface Homework {
  title: string;
  topic: string;
  subject: string;
  due: string;
  date: string;
  status: 'Due Today' | 'Upcoming';
  tone: SubjectTone;
  icon: IconName;
  id?: number;
  teacher?: string;
  instructions?: string;
}

export interface GradeRow {
  assessment: string;
  title: string;
  topic: string;
  subject: string;
  score: number;
  grade: string;
  date: string;
  tone: SubjectTone;
  icon: IconName;
  id?: number;
  teacher?: string;
  comment?: string;
  paper?: Picture;
  voice?: VoiceFeedback;
}

/** A teacher's recording about marked work. */
export interface VoiceFeedback {
  url: string;
  seconds: number;
}

export interface TeacherNoteItem {
  teacher: string;
  role: string;
  avatar: Picture;
  duration: string;
  text: string;
  date: string;
}

export interface FeedbackItem {
  title: string;
  topic: string;
  status: string;
  score: string;
  date: string;
  duration: string;
  text: string;
  paper: Picture;
  /** The marked work the feedback is on (its GradeRow id); absent when nothing is marked. */
  gradeId?: number;
  voice?: VoiceFeedback;
}

export interface ReportCardItem {
  id?: number;
  title: string;
  year: string;
  status: string;
  date: string;
  /** Where the card's file is; absent until it is published. */
  file?: string;
}

export interface PastReportItem {
  id?: number;
  file?: string;
  term: string;
  size: string;
}

export interface GuardianItem {
  id?: number;
  name: string;
  role: string;
  contact?: string;
  access: string;
  you: boolean;
  verified?: boolean;
  avatar: Picture;
}

export interface ParentAcademicsData {
  subjects: readonly SubjectScore[];
  homework: readonly Homework[];
  grades: readonly GradeRow[];
  teacherNotes: readonly TeacherNoteItem[];
  feedback: FeedbackItem;
  reportCard: ReportCardItem;
  pastReports: readonly PastReportItem[];
}

export interface ParentSettingsData {
  howTo: readonly { title: string; body: string; icon: IconName }[];
  qrPhone: Picture;
  guardians: readonly GuardianItem[];
  privacy: readonly { key: string; title: string; body: string; icon: IconName }[];
  digest: {
    title: string;
    body: string;
    phone: string;
    note: string;
    whatsapp: Picture;
    flag: Picture;
  };
  alerts: readonly { key: string; title: string; body: string; icon: IconName }[];
  account: readonly { label: string; value: string; icon: IconName }[];
}

export interface ParentSettingsPortalData {
  me: ParentMe;
  children: readonly PortalChild[];
  settings: ParentSettingsData;
}

export interface ParentAcademicsPortalData {
  me: ParentMe;
  children: readonly PortalChild[];
  term: string;
  academics: ParentAcademicsData;
}

export interface Thread {
  id: string;
  kind: 'teacher' | 'announcements' | 'support';
  name: string;
  avatar?: Picture;
  subject?: string;
  /** What the writer called the conversation. */
  topic?: string;
  /** What they are to the child, written out, in a conversation that hasn't started. */
  role?: string;
  child?: string;
  preview: string;
  previewLong: string;
  time: string;
  unread: number;
  online: boolean;
}

export interface ChatMessage {
  id?: number;
  /** In a child's conversation from a teacher's page the child ('child') or another parent ('family') writes too. */
  from: 'teacher' | 'me' | 'child' | 'family';
  /** The first name of a 'child' or 'family' writer. */
  by?: string;
  text: string;
  time: string;
  voice?: string;
  file?: { name: string; size: string; /** Opens the file; the sample's files are names only. */ url?: string };
}

export interface BookingDay {
  dow: string;
  date: string;
  /** The day's year, so a week across the new year keeps its dates. The sample days are in 2026. */
  year?: number;
  slots: readonly string[];
}

export interface BookingWeek {
  range: string;
  days: readonly BookingDay[];
}

export interface BookingConfig {
  teacher: string;
  types: readonly string[];
  range: string;
  days: readonly BookingDay[];
  /** The weeks the arrows move between; the samples have a second one of their own. */
  weeks?: readonly BookingWeek[];
  modes: readonly { key: string; label: string; icon: IconName }[];
}

export interface MeetingItem {
  id?: number;
  teacher: string;
  subject: string;
  child: string;
  when: string;
  status: string;
  avatar: Picture;
}

export interface AnnouncementItem {
  id?: number;
  title: string;
  body: string;
  date: string;
  icon: IconName;
  tone: SubjectTone;
}

export interface TeacherSummaryItem {
  name: string;
  detail: string;
  avatar: Picture;
}

/** Somebody the parent can write to about one of their children. */
export interface MessageContact {
  /** Their conversation about the child, or the key of one that starts with the parent's first message. */
  thread: string;
  name: string;
  detail: string;
  child: string;
  school: string;
  avatar?: Picture;
}

export interface ParentMessagesData {
  threads: readonly Thread[];
  chat: readonly ChatMessage[];
  messagesByThread?: Readonly<Record<string, readonly ChatMessage[]>>;
  booking: BookingConfig;
  meetings: readonly MeetingItem[];
  announcements: readonly AnnouncementItem[];
  teachers: readonly TeacherSummaryItem[];
  contacts: readonly MessageContact[];
  helpArt: Picture;
}

export interface ParentMessagesPortalData {
  me: ParentMe;
  children: readonly PortalChild[];
  messages: ParentMessagesData;
}

/** One fee on the term's invoice. */
export interface FeeLine {
  label: string;
  amount: number;
}

/** A settled payment in the family's payment history. */
export interface FeePayment {
  id?: number;
  date: string;
  method: string;
  amount: number;
}

/**
 * The parent's Fees & learning progress page (Edwin, 18 Dec 2026): the term's invoice and payments beside what the
 * child did with the term. Amounts are whole shillings.
 */
/** A skill or topic named in the monthly report. */
export interface ReportSkill {
  subject: string;
  topic: string;
}

/** The month's "Your Investment in Learning" report (Edwin, 18 Dec 2026). */
export interface LearningReport {
  /** "December". */
  month: string;
  /** "December 2026". */
  monthName: string;
  mastered: readonly ReportSkill[];
  improvements: readonly { subject: string; from: number; to: number }[];
  /** date as "11 Dec". */
  feedback: readonly { subject: string; work: string; teacher: string; comment: string; date: string }[];
  /** The Skill Tree's weakest skills: where help at home counts. */
  support: readonly ReportSkill[];
}

export interface ParentFeesData {
  learner: string;
  level: string;
  term: string;
  terms: readonly string[];
  currency: string;
  /** The term's invoice (number '' when the term has none); balance, when given, counts bursaries as settled. */
  invoice: { number: string; lines: readonly FeeLine[]; total: number; paid: number; balance?: number; due: string; overdue: boolean };
  payments: readonly FeePayment[];
  /** The subject whose mark rose most this term, and from what to what; null when none rose. */
  highlight: { subject: string; from: number; to: number } | null;
  /** Something to ask the child about at home; empty when there's nothing recent to ask about. */
  prompt: string;
  learning: { liveAttended: number; liveHeld: number; skills: number; passed: number; marked: number; books: number };
  /** The month's report; null while there is none to show. */
  report: LearningReport | null;
}

export interface ParentFeesPortalData {
  me: Pick<ParentMe, 'name' | 'mode' | 'avatar' | 'notifications'>;
  children: readonly PortalChild[];
  fees: ParentFeesData;
}
