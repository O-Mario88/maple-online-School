/**
 * View-model helpers for the redesigned Teacher Classes hub (/teach/class-spaces).
 * Shared between live Go API data and sample preview data.
 */
import { API_URL } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import type { ClassSpacesManager } from '@/mock/teacher-class-spaces';

export type SpaceStatus = 'active' | 'draft' | 'archived';
export type StatusFilterTab = 'all' | SpaceStatus;
export type SortMode = 'recent' | 'students' | 'coverage' | 'name';
export type JoinMethod = 'code' | 'whatsapp';
export type ThumbSource = number | { readonly uri: string };

export const GRADE_OPTIONS = ['O-Level', 'A-Level', 'Primary 7', 'Form 3', 'Mixed'] as const;
export const SUBJECT_OPTIONS = ['Mathematics', 'Science', 'English', 'Physics', 'Multiple Subjects'] as const;
export const TERM_OPTIONS = [
  { label: 'Term 3 (2026)', dates: '1 Oct – 20 Dec' },
  { label: 'Term 1 (2027)', dates: '2 Feb – 30 Apr' },
  { label: 'Holiday 2026', dates: '5 Jan – 6 Feb' },
] as const;

export const SORT_LABELS: Readonly<Record<SortMode, string>> = {
  recent: 'Recently Updated',
  students: 'Most Students',
  coverage: 'Highest Coverage',
  name: 'Name (A–Z)',
};

export interface ClassSpaceItem {
  readonly id: number;
  readonly title: string;
  readonly gradeLevel: string;
  readonly subject: string;
  readonly termTitle: string;
  readonly termDates: string;
  readonly capacity: number;
  readonly studentsCount: number;
  readonly curriculumCoverage: number;
  readonly joinMethod: JoinMethod;
  readonly joinCode: string;
  readonly joinUrl: string;
  readonly status: SpaceStatus;
  readonly thumb: ThumbSource | null;
  readonly updatedAt: string;
}

export interface ClassSpacesCounts {
  readonly active: number;
  readonly draft: number;
  readonly archived: number;
  readonly totalStudents: number;
  readonly subjectsCount: number;
  readonly avgCoverage: number;
}

export interface WeekScheduleSlot {
  readonly id: string;
  readonly dayIndex: number; // 0 = Mon .. 6 = Sun
  readonly timeRange: string;
  readonly title: string;
}

export interface TeachingTaskItem {
  readonly id: string;
  readonly title: string;
  readonly badge: string;
  readonly tone: 'danger' | 'warning' | 'info';
  readonly href: string;
}

export interface ClassSpacesViewModel {
  readonly counts: ClassSpacesCounts;
  readonly spaces: readonly ClassSpaceItem[];
  readonly referralUrl: string;
}

export function resolveThumb(raw: string): ThumbSource | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return { uri: trimmed };
  return { uri: `${API_URL.replace(/\/+$/, '')}/${trimmed.replace(/^\/+/, '')}` };
}

export function fillPercent(students: number, capacity: number): number {
  if (capacity <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((students / capacity) * 100)));
}

export function filterAndSortSpaces(
  spaces: readonly ClassSpaceItem[],
  status: StatusFilterTab,
  query: string,
  subject: string,
  term: string,
  sort: SortMode,
): ClassSpaceItem[] {
  const q = query.trim().toLowerCase();
  const list = spaces.filter((sp) => {
    if (status !== 'all' && sp.status !== status) return false;
    if (subject !== 'All Subjects' && sp.subject !== subject) return false;
    if (term !== 'All Terms' && sp.termTitle !== term) return false;
    if (!q) return true;
    return (
      sp.title.toLowerCase().includes(q) ||
      sp.subject.toLowerCase().includes(q) ||
      sp.gradeLevel.toLowerCase().includes(q) ||
      sp.joinCode.toLowerCase().includes(q)
    );
  });
  return [...list].sort((a, b) => {
    switch (sort) {
      case 'students':
        return b.studentsCount - a.studentsCount;
      case 'coverage':
        return b.curriculumCoverage - a.curriculumCoverage;
      case 'name':
        return a.title.localeCompare(b.title);
      default:
        return b.updatedAt.localeCompare(a.updatedAt);
    }
  });
}

export function uniqueSubjects(spaces: readonly ClassSpaceItem[]): string[] {
  const set = new Set<string>();
  for (const sp of spaces) {
    if (sp.subject.trim()) set.add(sp.subject.trim());
  }
  return ['All Subjects', ...Array.from(set)];
}

export function uniqueTerms(spaces: readonly ClassSpaceItem[]): string[] {
  const set = new Set<string>();
  for (const sp of spaces) {
    if (sp.termTitle.trim()) set.add(sp.termTitle.trim());
  }
  return ['All Terms', ...Array.from(set)];
}

export function inviteShareMessage(sp: ClassSpaceItem): string {
  return `Join ${sp.title} (${sp.gradeLevel} · ${sp.subject}) on Maple Global Online School with code ${sp.joinCode}: ${sp.joinUrl}`;
}

export function buildWeekStrip(weekStartISO?: string): {
  label: string;
  days: { dayIndex: number; short: string; dateNum: number }[];
} {
  const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const base = weekStartISO ? new Date(`${weekStartISO}T12:00:00`) : mondayOf(new Date());
  const valid = Number.isNaN(base.getTime()) ? mondayOf(new Date()) : base;
  const days = names.map((short, idx) => {
    const d = new Date(valid);
    d.setDate(valid.getDate() + idx);
    return { dayIndex: idx, short, dateNum: d.getDate() };
  });
  const end = new Date(valid);
  end.setDate(valid.getDate() + 6);
  const fmt = (d: Date) =>
    d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  const label = `${fmt(valid)} – ${fmt(end)} ${end.getFullYear()}`;
  return { label, days };
}

function mondayOf(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0);
  const offset = (copy.getDay() + 6) % 7;
  copy.setDate(copy.getDate() - offset);
  return copy;
}

export function fromApi(data: components['schemas']['TeacherClassSpacesPage']): ClassSpacesViewModel {
  return {
    counts: {
      active: data.counts.active,
      draft: data.counts.draft,
      archived: data.counts.archived,
      totalStudents: data.counts.total_students,
      subjectsCount: data.counts.subjects_count,
      avgCoverage: data.counts.avg_coverage,
    },
    spaces: data.spaces.map((sp) => ({
      id: sp.id,
      title: sp.title,
      gradeLevel: sp.grade_level,
      subject: sp.subject,
      termTitle: sp.term_title,
      termDates: sp.term_dates,
      capacity: sp.capacity,
      studentsCount: sp.students_count,
      curriculumCoverage: sp.curriculum_coverage,
      joinMethod: sp.join_method,
      joinCode: sp.join_code,
      joinUrl: sp.join_url,
      status: sp.status,
      thumb: resolveThumb(sp.thumb_url),
      updatedAt: sp.updated_at,
    })),
    referralUrl: data.referral_url,
  };
}

export function fromMock(m: ClassSpacesManager): ClassSpacesViewModel {
  const coverages = [84, 72, 76, 62];
  const spaces: ClassSpaceItem[] = m.classes.map((cl, idx) => {
    const parts = cl.subtitle.split('•').map((p) => p.trim());
    const gradeLevel = parts[0] || 'O-Level';
    const subject = parts[1] || 'Mathematics';
    const status = (cl.status.toLowerCase() as SpaceStatus) || 'active';
    const compact = cl.joinCode.replace(/\s+/g, '');
    return {
      id: idx + 1,
      title: cl.title,
      gradeLevel,
      subject,
      termTitle: cl.termTitle,
      termDates: cl.termDates,
      capacity: cl.capacity,
      studentsCount: cl.studentsCount,
      curriculumCoverage: coverages[idx % coverages.length],
      joinMethod: idx % 2 === 1 ? 'whatsapp' : 'code',
      joinCode: cl.joinCode,
      joinUrl: `https://maple.school/join/${compact}`,
      status,
      thumb: cl.thumb,
      updatedAt: new Date(Date.now() - idx * 3600_000).toISOString(),
    };
  });
  let active = 0;
  let draft = 0;
  let archived = 0;
  let totalStudents = 0;
  let covSum = 0;
  const subSet = new Set<string>();
  for (const sp of spaces) {
    if (sp.status === 'active') {
      active++;
      totalStudents += sp.studentsCount;
      covSum += sp.curriculumCoverage;
      subSet.add(sp.subject.toLowerCase());
    } else if (sp.status === 'draft') {
      draft++;
    } else {
      archived++;
    }
  }
  return {
    counts: {
      active,
      draft,
      archived,
      totalStudents,
      subjectsCount: subSet.size,
      avgCoverage: active > 0 ? Math.round(covSum / active) : 0,
    },
    spaces,
    referralUrl: 'https://maple.school/upgrade?ref=sarah-kimani',
  };
}
