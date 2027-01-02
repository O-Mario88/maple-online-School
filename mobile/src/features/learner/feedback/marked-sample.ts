/** The design build's marked assignment: the sample, answering as the Go API does, with nothing sent. */
import { useMemo, useState } from 'react';
import { Linking } from 'react-native';

import { addressOf } from '@/features/learner/work/work-sample';
import type { Thinking } from '@/features/learner/work/workspace';
import type { MockData } from '@/mock';

import { type MarkedActions, type MarkedPageData, type PracticeResult, practiceScore } from './marked';

type Sample = MockData['learner']['assignmentFeedback'];

/** The levels the sample's mark is read on: its school's O-Level scale (mock/school-academics.ts), as the API words it. */
const LEVELS: MarkedPageData['bands'] = (
  [
    [91, 'A+', 'Exceptional', 'Well done', 'good'],
    [80, 'A', 'Exceeding', 'Well done', 'good'],
    [65, 'B', 'Satisfactory', 'Well done', 'good'],
    [50, 'C', 'Elementary', 'Keep going', 'warning'],
    [0, 'D', 'Developing', "Let's work on this", 'danger'],
  ] as const
).map(([min, letter, level, verdict, tone]) => ({ min, label: `${letter} (${level})`, level, verdict, tone }));

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEK = 7;

/** The latest such weekday before today, so the page always reads as the reference does. */
function lastDay(name: string, before: Date): Date {
  const back = (before.getDay() - DAYS.indexOf(name) + WEEK - 1) % WEEK + 1;
  const day = new Date(before);
  day.setDate(day.getDate() - back);
  return day;
}

function pageFrom(f: Sample, thinking: Thinking | null): MarkedPageData {
  const marked = lastDay(f.marked, new Date());
  return {
    ...f,
    bands: LEVELS,
    assessment_id: 0,
    peer_review: false,
    peer_reviews: [],
    thinking,
    submitted_at: lastDay(f.submitted, marked).toISOString(),
    marked_at: marked.toISOString(),
    criteria: [...f.criteria],
    skills: [...f.skills],
    teacher: { ...f.teacher, id: 0, handle: '' },
    voice: { url: addressOf(f.voice.recording), seconds: f.voice.seconds },
    video: { ...f.video, url: addressOf(f.video.recording), chapters: [...f.video.chapters], transcript: [...f.video.transcript] },
    pdf_path: addressOf(f.pages[0].image),
    practice: { ...f.practice, questions: [...f.practice.questions], result: null },
    thread_id: null,
    quick_comments: [],
    change_reason: '',
    attempts: [],
    late_seconds: 0,
    model_answer: '',
  };
}

export function useSampleMarked(sample: Sample, thinking: Thinking | null = null): { work: MarkedPageData; actions: MarkedActions } {
  const [work, setWork] = useState(() => pageFrom(sample, thinking));
  const actions = useMemo<MarkedActions>(
    () => ({
      practise: async (picks) => {
        const { questions } = sample.practice;
        const result: PracticeResult = { picks, correct: practiceScore(questions, picks), total: questions.length, completed_at: new Date().toISOString() };
        setWork((w) => (w.practice ? { ...w, practice: { ...w.practice, result } } : w));
        return result;
      },
      message: async () => null,
      reflect: async (reflection) => setWork((w) => (w.thinking ? { ...w, thinking: { ...w.thinking, reflection } } : w)),
      download: async () => {
        await Linking.openURL(addressOf(sample.pages[0].image));
      },
    }),
    [sample],
  );
  return { work, actions };
}
