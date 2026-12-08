/**
 * Shared navigation helper that connects Digital Library books & subjects, Learner Home subject
 * tiles, Explore, and Class Spaces directly into the unified Subject Page (/learn/subjects/[key]).
 */
import type { Href } from 'expo-router';

const ALIASES: Readonly<Record<string, string>> = {
  'r.e.': 'religious-education',
  re: 'religious-education',
  cre: 'religious-education',
  ire: 'religious-education',
  maths: 'mathematics',
  math: 'mathematics',
  science: 'integrated-science',
  sst: 'social-studies',
  'history & political education': 'history',
};

/** Canonical slug for any subject name or shorthand ("R.E." -> "religious-education"). */
export function subjectSlug(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  // Strip leading class prefixes like "S3 · Mathematics · Quadratics" -> "mathematics"
  const parts = trimmed.split(/[·•]/).map((p) => p.trim()).filter(Boolean);
  const candidate =
    parts.length >= 2 && /^[ps]\d$/i.test(parts[0])
      ? parts[1]
      : parts[0] ?? trimmed;
  const cleaned = candidate.replace(/^[ps]\d\s+/i, '').trim();
  if (ALIASES[cleaned]) return ALIASES[cleaned];
  return cleaned.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'mathematics';
}

export interface SubjectLinkOptions {
  /** Known API subject key ("class-12", "subject-5"), when already resolved. */
  key?: string;
  /** Tab to open on the Subject Page ("resources", "overview", "topics", "exercises", "assignments", "assessments", "projects", "progress"). */
  tab?: string;
  /** Resource ID to open directly in Reference 1 (A4 Reading Workspace) inside the Subject Workspace. */
  readId?: string;
  /** Legacy alias for readId. */
  bookId?: string;
  /** Title of the book or notes opened from the Digital Library. */
  bookTitle?: string;
}

/** Builds a clickable route into /learn/subjects/[key] for any subject or book. */
export function subjectHrefFor(subjectName: string, opts: SubjectLinkOptions = {}): Href {
  const key = opts.key || subjectSlug(subjectName);
  const params: Record<string, string> = { key };
  if (opts.tab) params.tab = opts.tab;
  if (opts.readId) params.read = opts.readId;
  else if (opts.bookId) params.read = opts.bookId;
  if (opts.bookTitle) params.bookTitle = opts.bookTitle;
  return { pathname: '/learn/subjects/[key]', params } as Href;
}

/** Resolves a route param (either "class-12"/"subject-5" OR a subject slug like "biology") to the learner's real subject key. */
export function resolveSubjectKey(
  rawKey: string,
  subjects: readonly { key: string; slug: string; name: string }[],
): string | null {
  const direct = subjects.find((s) => s.key === rawKey);
  if (direct) return direct.key;
  const wanted = subjectSlug(rawKey);
  const exactSlug = subjects.find((s) => s.slug === wanted || subjectSlug(s.name) === wanted);
  if (exactSlug) return exactSlug.key;
  const partial = subjects.find(
    (s) =>
      subjectSlug(s.name).includes(wanted) ||
      wanted.includes(subjectSlug(s.name)),
  );
  return partial?.key ?? null;
}
