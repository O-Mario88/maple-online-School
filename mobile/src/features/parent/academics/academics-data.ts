import type { ReactNode } from 'react';

import type { GradeRow, Homework, ParentAcademicsPortalData, SubjectTone, VoiceFeedback } from '@/features/portal/portalTypes';
import type { IconName } from '@/lib/icons';

import { type ApiPortalChild, type ApiPortalMe, resolveSiteAsset } from '../settings/settings-data';

export interface ApiAcademicSubject {
  subject: string;
  score: number;
  delta: number | null;
  tone: string;
  icon: string;
}

export interface ApiAcademicHomework {
  id: number;
  title: string;
  topic: string;
  subject: string;
  due: string;
  date: string;
  status: string;
  tone: string;
  icon: string;
  teacher: string;
  instructions: string;
}

export interface ApiAcademicGrade {
  id: number;
  assessment: string;
  title: string;
  topic: string;
  subject: string;
  score: number;
  grade: string;
  date: string;
  tone: string;
  icon: string;
  teacher: string;
  comment: string;
  paper: string;
  voice: string;
  voice_seconds: number;
}

export interface ApiAcademicTeacherNote {
  id: number;
  teacher: string;
  role: string;
  avatar: string;
  duration: string;
  text: string;
  date: string;
}

export interface ApiAcademicFeedback {
  /** The mark in `grades` this is about; 0 when nothing is marked yet. */
  grade_id: number;
  title: string;
  topic: string;
  status: string;
  score: string;
  date: string;
  duration: string;
  text: string;
  paper: string;
  voice: string;
  voice_seconds: number;
}

export interface ApiAcademicReportCard {
  id: number;
  title: string;
  year: string;
  status: string;
  date: string;
  size: string;
  file: string;
}

export interface ApiAcademicPastReport {
  id: number;
  term: string;
  size: string;
  file: string;
}

export interface ApiParentAcademicsResponse {
  me: ApiPortalMe;
  children: ApiPortalChild[];
  selected_child_id: string;
  term: string;
  available_terms: string[];
  subjects: ApiAcademicSubject[];
  homework: ApiAcademicHomework[];
  grades: ApiAcademicGrade[];
  teacher_notes: ApiAcademicTeacherNote[];
  feedback: ApiAcademicFeedback;
  report_card: ApiAcademicReportCard;
  past_reports: ApiAcademicPastReport[];
}

export interface ParentAcademicsLive {
  availableTerms: readonly string[];
  onSelectTerm: (term: string) => void;
  onDownloadReportCard: (file: string, title: string) => void;
  onOpenHomework: (h: Homework) => void;
  onOpenGrade: (g: GradeRow) => void;
  /** The selected child's learner account, whose Skill Tree the Skill Tree tab reads; absent with none linked. */
  skillTree?: { learnerId: number; name: string };
  /** What the child's teachers set and how to help with it, at the top of the Overview. */
  help?: ReactNode;
}

const VALID_TONES: ReadonlySet<string> = new Set(['blue', 'red', 'orange', 'purple', 'green']);

function toTone(raw: string): SubjectTone {
  return (VALID_TONES.has(raw) ? raw : 'blue') as SubjectTone;
}

function toStatus(raw: string): 'Due Today' | 'Upcoming' {
  return raw === 'Due Today' ? 'Due Today' : 'Upcoming';
}

/** What the term picker says for a child whose school keeps no terms on Maple. */
export const NO_TERM = 'All work';

const voiceOf = (url: string, seconds: number): VoiceFeedback | undefined => (url && seconds > 0 ? { url, seconds } : undefined);

export function adaptParentAcademics(api: ApiParentAcademicsResponse, apiUrl: string): ParentAcademicsPortalData {
  return {
    me: {
      name: api.me.name,
      mode: api.me.mode || 'Parent Mode',
      avatar: resolveSiteAsset(api.me.avatar, apiUrl),
      notifications: api.me.notifications,
      unreadMessages: api.me.unread_messages,
    },
    children: api.children.map((c) => ({
      id: c.id,
      name: c.name,
      level: c.level,
      school: c.school,
      avatar: resolveSiteAsset(c.avatar, apiUrl),
    })),
    term: api.term || NO_TERM,
    academics: {
      subjects: api.subjects.map((s) => ({
        subject: s.subject,
        score: s.score,
        delta: s.delta,
        tone: toTone(s.tone),
        icon: (s.icon || 'book') as IconName,
      })),
      homework: api.homework.map((h) => ({
        title: h.title,
        topic: h.topic,
        subject: h.subject,
        due: h.due,
        date: h.date,
        status: toStatus(h.status),
        tone: toTone(h.tone),
        icon: (h.icon || 'doc') as IconName,
        id: h.id,
        teacher: h.teacher,
        instructions: h.instructions,
      })),
      grades: api.grades.map((g) => ({
        assessment: g.assessment,
        title: g.title,
        topic: g.topic,
        subject: g.subject,
        score: g.score,
        grade: g.grade,
        date: g.date,
        tone: toTone(g.tone),
        icon: (g.icon || 'doc') as IconName,
        id: g.id,
        teacher: g.teacher,
        comment: g.comment,
        paper: resolveSiteAsset(g.paper, apiUrl),
        voice: voiceOf(g.voice, g.voice_seconds),
      })),
      teacherNotes: api.teacher_notes.map((n) => ({
        teacher: n.teacher,
        role: n.role,
        avatar: resolveSiteAsset(n.avatar, apiUrl),
        duration: n.duration,
        text: n.text,
        date: n.date,
      })),
      feedback: {
        title: api.feedback.title,
        topic: api.feedback.topic,
        status: api.feedback.status,
        score: api.feedback.score,
        date: api.feedback.date,
        duration: api.feedback.duration,
        text: api.feedback.text,
        paper: resolveSiteAsset(api.feedback.paper, apiUrl),
        gradeId: api.feedback.grade_id || undefined,
        voice: voiceOf(api.feedback.voice, api.feedback.voice_seconds),
      },
      reportCard: {
        id: api.report_card.id,
        title: api.report_card.title,
        year: api.report_card.year,
        status: api.report_card.status,
        date: api.report_card.date,
        file: api.report_card.file || undefined,
      },
      pastReports: api.past_reports.map((p) => ({
        id: p.id,
        term: p.term,
        size: p.size,
        file: p.file || undefined,
      })),
    },
  };
}

/** The Academics page's tabs, in the approved order (the Skill Tree tab follows Report Cards: Edwin, 17 Dec 2026). */
export const ACADEMICS_TABS = ['Overview', 'Assignments', 'Grades', 'Report Cards', 'Skill Tree'] as const;
export type AcademicsTab = (typeof ACADEMICS_TABS)[number];

/** The tab a ?tab= slug opens (the parent home sidebar's links); anything else opens Overview. */
export function academicsStartTab(slug: string | undefined): AcademicsTab {
  return ACADEMICS_TABS.find((t) => t.toLowerCase().replace(/ /g, '-') === slug) ?? 'Overview';
}
