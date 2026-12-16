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
  delta: number;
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
}

export interface ReportCardItem {
  id?: number;
  title: string;
  year: string;
  status: string;
  date: string;
}

export interface PastReportItem {
  id?: number;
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
  child?: string;
  preview: string;
  previewLong: string;
  time: string;
  unread: number;
  online: boolean;
}

export interface ChatMessage {
  id?: number;
  from: 'teacher' | 'me';
  text: string;
  time: string;
  voice?: string;
  file?: { name: string; size: string };
}

export interface BookingDay {
  dow: string;
  date: string;
  slots: readonly string[];
}

export interface BookingConfig {
  teacher: string;
  types: readonly string[];
  range: string;
  days: readonly BookingDay[];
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

export interface ParentMessagesData {
  threads: readonly Thread[];
  chat: readonly ChatMessage[];
  messagesByThread?: Readonly<Record<string, readonly ChatMessage[]>>;
  booking: BookingConfig;
  meetings: readonly MeetingItem[];
  announcements: readonly AnnouncementItem[];
  teachers: readonly TeacherSummaryItem[];
  helpArt: Picture;
}

export interface ParentMessagesPortalData {
  me: ParentMe;
  children: readonly PortalChild[];
  messages: ParentMessagesData;
}
