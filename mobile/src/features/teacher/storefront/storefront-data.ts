/**
 * Pure domain types, converters, validation, and save payload builders
 * for the Teacher Storefront & Growth Promotions Editor (/teach/storefront).
 */
import { Maple } from '@/constants/maple';
import type { IconName } from '@/lib/icons';
import type { StorefrontEditor } from '@/mock/teacher-storefront';

export type SubjectTone = 'blue' | 'warning' | 'good';

export interface StorefrontSubject {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly tone: SubjectTone;
  readonly icon: IconName;
  readonly featured: boolean;
}

export interface TutoringDaySlot {
  readonly day: string;
  readonly available: boolean;
  readonly start: string | null;
  readonly end: string | null;
}

export interface StorefrontPromotion {
  readonly id: string;
  readonly active: boolean;
  readonly title: string;
  readonly discount_percent: number;
  readonly description: string;
  readonly valid_range: string;
}

export interface StorefrontReview {
  readonly learner: string;
  readonly rating: number;
  readonly text: string;
  readonly at: string;
}

export interface StorefrontEditorConfig {
  readonly display_name?: string;
  readonly timezone?: string;
  readonly subjects?: readonly StorefrontSubject[];
  readonly tutoring_hours?: readonly TutoringDaySlot[];
  readonly promotions?: readonly StorefrontPromotion[];
}

export interface TeacherStorefrontApiResponse {
  handle: string;
  name: string;
  title: string;
  banner_url: string | null;
  avatar_url: string | null;
  intro_video_url: string | null;
  quotes: string[];
  tags: string[];
  about: string[];
  highlights: string[];
  published?: boolean;
  editor_config?: StorefrontEditorConfig;
  tutoring?: {
    subject: string;
    price_minor: number;
    currency: string;
    minutes: number;
    available: boolean;
  } | null;
  figures: {
    students: number;
    rating: number;
    reviews: number;
  };
  reviews: StorefrontReview[];
}

export interface StorefrontViewModel {
  readonly displayName: string;
  readonly handle: string;
  readonly roleTitle: string;
  readonly bio: string;
  readonly introVideoUrl: string;
  readonly published: boolean;
  readonly timezone: string;
  readonly avatar?: number | { readonly uri: string };
  readonly tutoringPrice: number;
  readonly tutoringCurrency: string;
  readonly tutoringMinutes: number;
  readonly tutoringAvailable: boolean;
  readonly studentsCount: number;
  readonly rating: number;
  readonly reviewsCount: number;
  readonly reviews: readonly StorefrontReview[];
  readonly subjects: readonly StorefrontSubject[];
  readonly tutoringHours: readonly TutoringDaySlot[];
  readonly promotions: readonly StorefrontPromotion[];
}

export interface SaveStorefrontPayload {
  readonly handle: string;
  readonly title: string;
  readonly intro_video_url: string | null;
  readonly about: readonly string[];
  readonly tags: readonly string[];
  readonly highlights: readonly string[];
  readonly published: boolean;
  readonly editor_config: StorefrontEditorConfig;
  readonly tutoring: {
    readonly subject: string;
    readonly price_minor: number;
    readonly currency: string;
    readonly minutes: number;
    readonly available: boolean;
  };
}

export const TIMEZONE_OPTIONS = [
  'East Africa Time (EAT)',
  'Central Africa Time (CAT)',
  'West Africa Time (WAT)',
  'Greenwich Mean Time (GMT)',
] as const;

export const START_TIME_OPTIONS = ['8:00 AM', '9:00 AM', '1:00 PM', '3:00 PM', '4:00 PM', '5:00 PM'] as const;
export const END_TIME_OPTIONS = ['12:00 PM', '4:00 PM', '5:00 PM', '7:00 PM', '8:00 PM', '9:00 PM'] as const;
export const SESSION_MINUTE_OPTIONS = [30, 45, 60] as const;

export const DEFAULT_HOURS: readonly TutoringDaySlot[] = [
  { day: 'Mon', available: true, start: '3:00 PM', end: '8:00 PM' },
  { day: 'Tue', available: true, start: '3:00 PM', end: '8:00 PM' },
  { day: 'Wed', available: true, start: '3:00 PM', end: '8:00 PM' },
  { day: 'Thu', available: true, start: '3:00 PM', end: '8:00 PM' },
  { day: 'Fri', available: true, start: '3:00 PM', end: '8:00 PM' },
  { day: 'Sat', available: true, start: '9:00 AM', end: '5:00 PM' },
  { day: 'Sun', available: false, start: null, end: null },
];

export const DEFAULT_SUBJECTS: readonly StorefrontSubject[] = [
  {
    id: 'sub-1',
    title: 'O-Level Mathematics',
    description: 'Exam preparation, problem solving, and past papers.',
    tags: ['O-Level', 'Exam Prep'],
    tone: 'blue',
    icon: 'chart',
    featured: true,
  },
  {
    id: 'sub-2',
    title: 'Lower Secondary Maths',
    description: 'Build strong foundations with clear explanations.',
    tags: ['Lower Secondary', 'Foundation'],
    tone: 'warning',
    icon: 'grid',
    featured: true,
  },
  {
    id: 'sub-3',
    title: 'Primary Mathematics',
    description: 'Fun and engaging lessons for young learners.',
    tags: ['Primary', 'Concept Building'],
    tone: 'good',
    icon: 'book',
    featured: true,
  },
];

export function subjectToneColors(tone: SubjectTone): { fg: string; bg: string } {
  if (tone === 'good') return { fg: Maple.successText, bg: Maple.successSoft };
  if (tone === 'warning') return { fg: Maple.warningText, bg: Maple.warningSoft };
  return { fg: Maple.blue, bg: Maple.blueSelected };
}

const HANDLE_RE = /^[a-z0-9][a-z0-9-]{1,39}$/;

export function normalizeHandle(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export function validateHandle(raw: string): string | null {
  const clean = raw.trim().toLowerCase().replace(/^@+/, '');
  if (!HANDLE_RE.test(clean)) {
    return 'Use 2–40 lowercase letters, numbers, or hyphens (e.g. sarahn).';
  }
  return null;
}

export function formatDayCompact(slot: TutoringDaySlot): string {
  if (!slot.available || !slot.start || !slot.end) return 'Off';
  const short = (t: string) => t.replace(':00 ', ' ').replace(' ', '');
  return `${short(slot.start)}–${short(slot.end)}`;
}

export function initialsOf(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('') || 'T'
  );
}

export function fromApi(api: TeacherStorefrontApiResponse): StorefrontViewModel {
  const cfg = api.editor_config ?? {};
  const subjects =
    Array.isArray(cfg.subjects) && cfg.subjects.length > 0 ? cfg.subjects : DEFAULT_SUBJECTS;
  const hours =
    Array.isArray(cfg.tutoring_hours) && cfg.tutoring_hours.length === 7
      ? cfg.tutoring_hours
      : DEFAULT_HOURS;
  const promotions = Array.isArray(cfg.promotions) ? cfg.promotions : [];

  return {
    displayName: cfg.display_name?.trim() || api.name || 'Teacher',
    handle: api.handle,
    roleTitle: api.title || 'Online Teacher & Tutor',
    bio: (api.about ?? []).join('\n\n'),
    introVideoUrl: api.intro_video_url ?? '',
    published: api.published ?? true,
    timezone: cfg.timezone || TIMEZONE_OPTIONS[0],
    avatar: api.avatar_url ? { uri: api.avatar_url } : undefined,
    tutoringPrice: api.tutoring?.price_minor ?? 40000,
    tutoringCurrency: api.tutoring?.currency || 'UGX',
    tutoringMinutes: api.tutoring?.minutes ?? 60,
    tutoringAvailable: api.tutoring?.available ?? true,
    studentsCount: api.figures?.students ?? 0,
    rating: api.figures?.rating ?? 0,
    reviewsCount: api.figures?.reviews ?? 0,
    reviews: api.reviews ?? [],
    subjects,
    tutoringHours: hours,
    promotions,
  };
}

export function fromMock(sf: StorefrontEditor): StorefrontViewModel {
  return {
    displayName: sf.displayName,
    handle: sf.username,
    roleTitle: sf.roleTitle,
    bio: sf.bio,
    introVideoUrl: 'https://maple.school/videos/sarah-intro.mp4',
    published: true,
    timezone: sf.timezone,
    avatar: sf.avatar,
    tutoringPrice: 40000,
    tutoringCurrency: 'UGX',
    tutoringMinutes: 60,
    tutoringAvailable: true,
    studentsCount: 102,
    rating: Number(sf.rating) || 4.9,
    reviewsCount: sf.reviewsCount,
    reviews: [
      {
        learner: 'Mary N.',
        rating: 5,
        text: 'Ms. Sarah breaks down quadratic equations so clearly. My test score jumped from 68% to 89%!',
        at: '2026-12-01T10:00:00Z',
      },
      {
        learner: 'Daniel O.',
        rating: 5,
        text: 'Patient, structured, and always shares worked practice sheets right after each session.',
        at: '2026-11-26T15:30:00Z',
      },
    ],
    subjects: sf.subjects.map((sub, idx) => ({
      id: sub.id,
      title: sub.title,
      description: sub.description,
      tags: sub.tags,
      tone: idx === 0 ? 'blue' : idx === 1 ? 'warning' : 'good',
      icon: sub.icon,
      featured: sub.featured,
    })),
    tutoringHours: sf.tutoringHours.map((h) => ({
      day: h.day,
      available: Boolean(h.start && h.end),
      start: h.start,
      end: h.end,
    })),
    promotions: [
      {
        id: 'promo-1',
        active: sf.promotion.status === 'Active',
        title: sf.promotion.title,
        discount_percent: 10,
        description: sf.promotion.description,
        valid_range: sf.promotion.validRange,
      },
    ],
  };
}

export function buildStorefrontSavePayload(input: {
  displayName: string;
  handle: string;
  roleTitle: string;
  bio: string;
  introVideoUrl: string;
  published: boolean;
  timezone: string;
  tutoringPrice: number;
  tutoringCurrency: string;
  tutoringMinutes: number;
  tutoringAvailable: boolean;
  subjects: readonly StorefrontSubject[];
  tutoringHours: readonly TutoringDaySlot[];
  promotions: readonly StorefrontPromotion[];
}): { payload?: SaveStorefrontPayload; error?: string } {
  const displayName = input.displayName.trim();
  if (!displayName) return { error: 'Enter a display name for your public storefront.' };

  const cleanHandle = input.handle.trim().toLowerCase().replace(/^@+/, '');
  const handleErr = validateHandle(cleanHandle);
  if (handleErr) return { error: handleErr };

  const title = input.roleTitle.trim();
  if (!title) return { error: 'Enter your role or teaching title.' };

  if (!Number.isFinite(input.tutoringPrice) || input.tutoringPrice <= 0) {
    return { error: 'Enter a positive tutoring rate.' };
  }

  const about = input.bio
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const tags = Array.from(
    new Set(
      input.subjects
        .filter((s) => s.featured)
        .flatMap((s) => [s.title, ...s.tags])
        .slice(0, 8),
    ),
  );

  const primarySubject = input.subjects.find((s) => s.featured)?.title || 'Mathematics';

  return {
    payload: {
      handle: cleanHandle,
      title,
      intro_video_url: input.introVideoUrl.trim() || null,
      about,
      tags,
      highlights: input.subjects.filter((s) => s.featured).map((s) => s.title),
      published: input.published,
      editor_config: {
        display_name: displayName,
        timezone: input.timezone,
        subjects: [...input.subjects],
        tutoring_hours: [...input.tutoringHours],
        promotions: [...input.promotions],
      },
      tutoring: {
        subject: primarySubject,
        price_minor: Math.round(input.tutoringPrice),
        currency: input.tutoringCurrency || 'UGX',
        minutes: input.tutoringMinutes,
        available: input.tutoringAvailable,
      },
    },
  };
}
