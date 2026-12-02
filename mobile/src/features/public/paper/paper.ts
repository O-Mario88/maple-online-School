/**
 * The public past paper page, /past-papers/{board}/{subject}/{year}, as the design draws it: one exam
 * paper with Question 1 free to answer and mark, its facts, and what an account adds. Real builds read it from GET /api/v1/site/past-papers/{board}/{subject}/{year}/; the
 * sample build draws mock/public.ts's pastPaperPages.
 */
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

export interface PaperPage {
  paper: Paper;
  sub: string;
  hero: Picture | null;
  benefits: readonly string[];
}

/** The sample's past paper pages (mock/public.ts), in the shape the page needs. */
export interface SamplePaperPages {
  sub: string;
  benefits: readonly string[];
  heroPhoto: Picture;
  papers: readonly Paper[];
}

const served = (base: string, url: string | null): Picture | null => (url ? { uri: `${base}${url}` } : null);

/** The page from the API; pictures are served from base. */
export function paperPageFromApi(api: ApiPage, base: string): PaperPage {
  const p = api.paper;
  const q = p.question;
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
  };
}

/** The sample's paper at this address (any letter case), or null when the sample hasn't got it. */
export function samplePaperPage(pages: SamplePaperPages, board?: string, subject?: string, year?: string): PaperPage | null {
  const paper = findPaper(pages.papers, board, subject, year);
  if (!paper) return null;
  return { paper, sub: pages.sub, hero: pages.heroPhoto, benefits: pages.benefits };
}

/** The board and the exam as a paper is known ("UNEB", "UCE"): the first word of its title and of its exam. */
export const boardShort = (paper: Pick<Paper, 'title'>): string => paper.title.split(' ')[0];
export const examShort = (paper: Pick<Paper, 'exam'>): string => paper.exam.split(' ')[0];

/** The breadcrumb after Home: Past Papers › board › exam › subject › year. */
export function paperCrumbs(paper: Paper): string[] {
  return ['Past Papers', boardShort(paper), examShort(paper), paper.subjectName, paper.year];
}
