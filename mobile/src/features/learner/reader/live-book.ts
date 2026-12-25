/**
 * A library item from the API as the book reader draws it: the item's head (cover, title, format, who
 * uploaded it and the learner's progress), the book's pages when Maple holds it as a PDF (or else its
 * web address to open), and related items: those sharing its outcomes or topics as the curriculum review placed
 * them (GET /api/v1/library/items/{id}/related/), or else other items in its subject.
 * The reader's own tools (contents, notes, bookmarks, highlights, search) come from the book and the
 * learner's own records, not from here.
 */
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';
import { apiAddress, itemHref, type LibraryItem, typeLabel } from '@/lib/library/library';
import { shelfLevel } from '@/lib/library/hub-from-api';

type Progress = components['schemas']['LibraryProgress'];

/** How many related resources the side panel lists. */
const RELATED = 4;
const SEP = '  •  ';
const DAY_MS = 24 * 60 * 60 * 1000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

const ICON: Readonly<Record<string, IconName>> = {
  textbook: 'book',
  video: 'video',
  notes: 'notes',
  worksheet: 'clipboard',
  mock_exam: 'clipboard',
  slides: 'screen',
  teacher_guide: 'notes',
};

export interface LiveBook {
  id: string;
  title: string;
  /** "Social Studies  •  Senior 2", or what of it the item has. */
  sub: string;
  /** The subject alone, for the reader's breadcrumb, or empty. */
  subject: string;
  /** The class level it is for, "" for every level. */
  level: string;
  format: string;
  uploader: string;
  about: string;
  /** The cover picture, or none (the reader draws the kind's icon). */
  cover: { uri: string } | null;
  icon: IconName;
  /** The file or link it opens, or none. */
  href: string | null;
  /** The book Maple holds (a PDF), which Maple's reader draws page by page; none for a web address. */
  file: string | null;
  /** Where it opens, in words, or none when there is nothing to open. */
  opensAt: string | null;
  /** The open button's words. */
  open: string;
  percent: number;
  completed: boolean;
  lastOpened: string | null;
  /** Maple keeps reading progress for learners only; anyone else reads without any. */
  keepsProgress: boolean;
  /** Where the learner is in it, kept when they open it again. */
  lastPosition: number;
  /** Other items in its subject, each with its kind's icon. */
  related: readonly { id: string; title: string; meta: string; icon: IconName }[];
}

interface LiveBookSources {
  item: LibraryItem;
  /** The learner's progress; null for a reader who isn't a learner. */
  progress: Progress | null;
  library: readonly LibraryItem[];
  /** The items sharing its outcomes or topics, most shared first; when there are none, its subject's stand in. */
  related?: readonly LibraryItem[];
  /** Where the API serves pictures and item files from. */
  apiBase: string;
}

const meta = (i: LibraryItem) => [typeLabel(i.content_type), shelfLevel(i.class_level_name)].filter(Boolean).join(SEP);

function opensAt(item: LibraryItem): string | null {
  if (item.file_url) return 'Opens the uploaded file';
  if (item.external_url) {
    try {
      return `Opens on ${new URL(item.external_url).host}`;
    } catch {
      return 'Opens its link';
    }
  }
  return null;
}

function percentOf(p: Progress): number {
  if (p.is_completed) return 100;
  const n = Math.round(Number(p.completion_percentage));
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0;
}

function relatedTo(item: LibraryItem, library: readonly LibraryItem[], placed: readonly LibraryItem[]): readonly LibraryItem[] {
  if (placed.length > 0) return placed.slice(0, RELATED);
  return item.subject_name ? library.filter((i) => i.id !== item.id && i.subject_name === item.subject_name).slice(0, RELATED) : [];
}

export function liveBookFrom({ item, progress, library, related: placed = [], apiBase }: LiveBookSources): LiveBook {
  const format = typeLabel(item.content_type);
  const related = relatedTo(item, library, placed);
  return {
    id: item.id,
    title: item.title,
    sub: [item.subject_name, shelfLevel(item.class_level_name)].filter(Boolean).join(SEP),
    subject: item.subject_name ?? '',
    level: shelfLevel(item.class_level_name),
    format,
    uploader: item.uploader_name,
    about: item.description,
    cover: item.cover ? { uri: apiAddress(item.cover, apiBase) } : null,
    icon: ICON[item.content_type] ?? 'doc',
    href: itemHref(item, apiBase),
    file: item.file_url ? itemHref({ file_url: item.file_url, external_url: '' }, apiBase) : null,
    opensAt: opensAt(item),
    open: item.content_type === 'video' ? 'Play Video' : `Open ${format}`,
    percent: progress ? percentOf(progress) : 0,
    completed: progress?.is_completed ?? false,
    lastOpened: progress?.last_accessed ?? null,
    keepsProgress: progress !== null,
    lastPosition: progress?.last_position ?? 0,
    related: related.map((i) => ({ id: i.id, title: i.title, meta: meta(i), icon: ICON[i.content_type] ?? 'doc' })),
  };
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** "Last opened today", "yesterday", "28 Nov 2026", or "Not opened yet". */
export function lastOpenedLabel(iso: string | null, now: Date): string {
  if (!iso) return 'Not opened yet';
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return 'Not opened yet';
  const days = Math.round((startOfDay(now) - startOfDay(at)) / DAY_MS);
  if (days <= 0) return 'Last opened today';
  if (days === 1) return 'Last opened yesterday';
  return `Last opened ${at.getDate()} ${MONTHS[at.getMonth()]} ${at.getFullYear()}`;
}
