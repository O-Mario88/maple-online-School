/**
 * The public past paper page, /past-papers/{board}/{subject}/{year}, as the design draws it: one exam
 * paper with Question 1 free to answer and mark, the boards and subjects in the sidebar, and what an
 * account adds. Real builds read it from GET /api/v1/site/past-papers/{board}/{subject}/{year}/; the
 * sample build draws mock/public.ts's pastPaperPages.
 */
import type { Href } from 'expo-router';

import type { Picture } from '@/components/picture';
import type { components } from '@/lib/api/schema';
import { type ExpectedPart, findPaper } from '@/lib/past-paper';

type ApiPage = components['schemas']['SitePastPaper'];

export interface PaperQuestion {
  marks: number;
  parts: readonly { label: string; text: string }[];
  figure: Picture | null;
  /** What the figure shows, for screen readers. */
  figureLabel: string;
  /** The numbers that earn marks when they appear in the answer. */
  expected: readonly ExpectedPart[];
  solution: readonly string[];
  hint: string;
}

export interface Paper {
  board: string;
  subject: string;
  year: string;
  title: string;
  boardName: string;
  exam: string;
  subjectName: string;
  level: string;
  /** The board's crest; boards without one show their flag. */
  crest: Picture | null;
  flag: string;
  totalMarks: number;
  duration: string;
  questions: number;
  files: string;
  formulae: readonly string[];
  q1: PaperQuestion;
}

/** A board or subject in the sidebar; a subject with no paper on this board opens nothing. */
export interface PaperLink {
  label: string;
  href: Href | null;
  active: boolean;
}

export interface PaperVideo {
  title: string;
  length: string;
  meta: string;
  photo: Picture;
}

export interface PaperPage {
  paper: Paper;
  sub: string;
  hero: Picture | null;
  benefits: readonly string[];
  boards: readonly PaperLink[];
  subjects: readonly PaperLink[];
  /** Video lessons on the paper's topics: the sample's only, as no lesson is linked to a paper yet. */
  videos: readonly PaperVideo[];
}

/** The sample's past paper pages (mock/public.ts), in the shape the page needs. */
export interface SamplePaperPages {
  sub: string;
  boards: readonly { label: string; href: string }[];
  subjects: readonly string[];
  benefits: readonly string[];
  heroPhoto: Picture;
  videos: readonly PaperVideo[];
  papers: readonly Paper[];
}

/** A past paper page's address: never a script or another site. */
const PAPER_PATH = /^\/past-papers\/[a-z0-9-]+\/[a-z0-9-]+\/\d{4}$/;

const paperHref = (board: string, subject: string, year: string): Href => `/past-papers/${board}/${subject}/${year}` as Href;

const served = (base: string, url: string | null): Picture | null => (url ? { uri: `${base}${url}` } : null);

/** The page from the API; pictures are served from base, and links go only to other past papers. */
export function paperPageFromApi(api: ApiPage, base: string): PaperPage {
  const p = api.paper;
  const q = p.question;
  const link = (l: ApiPage['boards'][number]): PaperLink => ({ label: l.label, href: PAPER_PATH.test(l.href) ? (l.href as Href) : null, active: l.active });
  return {
    paper: {
      board: p.board,
      subject: p.subject,
      year: String(p.year),
      title: p.title,
      boardName: p.board_name,
      exam: p.exam,
      subjectName: p.subject_name,
      level: p.level,
      crest: served(base, p.crest_url),
      flag: p.flag,
      totalMarks: p.total_marks,
      duration: p.duration,
      questions: p.questions,
      files: p.files,
      formulae: p.formulae,
      q1: {
        marks: q.marks,
        parts: q.parts.map((part) => ({ label: part.label, text: part.text })),
        figure: served(base, q.figure_url),
        figureLabel: q.figure_label,
        expected: q.expected.map((e) => ({ part: e.part, value: e.value, marks: e.marks })),
        solution: q.solution,
        hint: q.hint,
      },
    },
    sub: api.sub,
    hero: served(base, api.hero_url),
    benefits: api.benefits,
    boards: api.boards.map(link),
    subjects: api.subjects.map(link),
    videos: [],
  };
}

/** The sample's paper at this address (any letter case), or null when the sample hasn't got it. */
export function samplePaperPage(pages: SamplePaperPages, board?: string, subject?: string, year?: string): PaperPage | null {
  const paper = findPaper(pages.papers, board, subject, year);
  if (!paper) return null;
  const boardOf = (href: string) => href.split('/')[2];
  return {
    paper,
    sub: pages.sub,
    hero: pages.heroPhoto,
    benefits: pages.benefits,
    boards: pages.boards.map((b) => ({ label: b.label, href: b.href as Href, active: boardOf(b.href) === paper.board })),
    subjects: pages.subjects.map((label) => {
      const other = pages.papers.find((p) => p.board === paper.board && p.subjectName === label);
      return { label, href: other ? paperHref(other.board, other.subject, other.year) : null, active: label === paper.subjectName };
    }),
    videos: pages.videos,
  };
}
