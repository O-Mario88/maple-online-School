/**
 * What the Q&A review page holds while the teacher works: the tab, search and order of the answers, the
 * feedback each composer holds, and the answers as the teacher changes them. Real builds send each change
 * to the API through QaOps (and keep unsent feedback as a draft there); the sample build keeps changes on
 * the page.
 */
import { useEffect, useMemo, useRef, useState } from 'react';

import { canSend } from '@/lib/network/feedback-files';
import { type AnswerReview, type AnswerSort, type AnswerTab, answerCounts, type FeedbackFile, filterAnswers, type QuestionReview } from '@/lib/network/review';
import { toast } from '@/lib/toast';

import { type UploadFeedbackFile, useFeedbackFiles } from './use-feedback-files';

export interface QuestionChange {
  title?: string;
  prompt?: string;
  concepts?: readonly string[];
  open?: boolean;
}

/** Real builds: each resolves false (or null) when the API refused, and the page keeps what it had. */
export interface QaOps {
  feedback: (answerId: string, text: string, helpful: boolean, files: readonly FeedbackFile[]) => Promise<boolean>;
  upload: UploadFeedbackFile;
  helpful: (answerId: string, on: boolean) => Promise<boolean>;
  draft: (answerId: string, text: string) => Promise<void>;
  /** How many learners were reminded, or null when it didn't go. */
  remind: () => Promise<number | null>;
  edit: (change: QuestionChange) => Promise<boolean>;
}

const DRAFT_PAUSE_MS = 800;

export function useQaReview(review: QuestionReview, ops: QaOps | undefined, firstTab: AnswerTab) {
  const [tab, setTab] = useState<AnswerTab>(firstTab);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [sort, setSort] = useState<AnswerSort>('newest');
  const [answers, setAnswers] = useState<readonly AnswerReview[]>(review.answers);
  const [texts, setTexts] = useState<Readonly<Record<string, string>>>(() => Object.fromEntries(review.answers.map((a) => [a.id, a.draft])));
  const [editing, setEditing] = useState<ReadonlySet<string>>(new Set());
  const [sending, setSending] = useState<string | null>(null);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const media = useFeedbackFiles(ops?.upload);

  // A refetch brings the API's answers; what the teacher is typing stays.
  const [fetched, setFetched] = useState(review.answers);
  if (fetched !== review.answers) {
    setFetched(review.answers);
    setAnswers(review.answers);
  }
  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  const counts = useMemo(() => {
    const now = answerCounts(answers);
    const was = answerCounts(review.answers);
    const p = review.progress;
    return { all: p.answered, needs: p.needsFeedback + now.needs - was.needs, reviewed: p.reviewed + now.reviewed - was.reviewed, helpful: now.helpful };
  }, [answers, review.answers, review.progress]);

  const patch = (id: string, change: Partial<AnswerReview>) => setAnswers((xs) => xs.map((a) => (a.id === id ? { ...a, ...change } : a)));
  const answer = (id: string) => answers.find((a) => a.id === id);

  return {
    tab,
    setTab,
    query,
    setQuery,
    searching,
    toggleSearch: () => {
      setSearching((x) => !x);
      setQuery('');
    },
    sort,
    setSort,
    counts,
    shown: filterAnswers(answers, tab, query, sort),
    text: (id: string) => texts[id] ?? '',
    editing: (id: string) => editing.has(id),
    sending,
    media,
    canSend: (id: string) => canSend(texts[id] ?? '', media.files(id)),
    /** The composer's text; a real build keeps it as a draft once the teacher pauses. */
    type: (id: string, value: string) => {
      setTexts((t) => ({ ...t, [id]: value }));
      if (!ops) return;
      clearTimeout(timers.current.get(id));
      timers.current.set(
        id,
        setTimeout(() => void ops.draft(id, value), DRAFT_PAUSE_MS),
      );
    },
    startEdit: (id: string) => {
      setTexts((t) => ({ ...t, [id]: answer(id)?.feedback ?? '' }));
      media.begin(id, answer(id)?.files ?? []);
      setEditing((e) => new Set(e).add(id));
    },
    send: async (id: string) => {
      const a = answer(id);
      const value = (texts[id] ?? '').trim();
      const files = media.files(id);
      if (!a || !canSend(value, files)) return;
      clearTimeout(timers.current.get(id));
      setSending(id);
      try {
        const ok = ops ? await ops.feedback(id, value, a.helpful, files) : true;
        if (!ok) return;
        patch(id, { feedback: value, sent: true, files, draft: '' });
        setTexts((t) => ({ ...t, [id]: '' }));
        media.clear(id);
        setEditing((e) => {
          const next = new Set(e);
          next.delete(id);
          return next;
        });
      } finally {
        setSending(null);
      }
    },
    toggleHelpful: async (id: string) => {
      const a = answer(id);
      if (!a) return;
      patch(id, { helpful: !a.helpful });
      const ok = ops ? await ops.helpful(id, !a.helpful) : true;
      if (!ok) patch(id, { helpful: a.helpful });
    },
    remind: async () => {
      if (!ops) {
        toast(`Reminded ${review.progress.notAnswered ?? 0} learners.`);
        return;
      }
      const n = await ops.remind();
      if (n != null) toast(n === 1 ? 'Reminded 1 learner.' : `Reminded ${n} learners.`);
    },
  };
}

export type QaState = ReturnType<typeof useQaReview>;
