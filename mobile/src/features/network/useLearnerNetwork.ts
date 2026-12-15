import { useState } from 'react';

import type { FeedTab, LearnerNetworkHome, MyMarks, NetQuestion } from '@/lib/network/learner-home';

/**
 * What the learner home's buttons do. The sample build keeps answers, joins and saves on the page;
 * real builds pass these to send them to the API (each resolves false when it couldn't).
 */
export interface NetworkOps {
  answer: (q: NetQuestion, text: string) => Promise<boolean>;
  ask: (text: string) => Promise<boolean>;
  join: (id: string) => Promise<boolean>;
  helpful: (id: string, on: boolean) => Promise<boolean>;
  save: (id: string, on: boolean) => Promise<boolean>;
  /** Sends a post to Maple's moderators with the reason chosen. */
  report: (id: string, reason: ReportReason) => Promise<boolean>;
}

export const REPORT_REASONS = ['Unkind or bullying', 'Not safe or not appropriate', 'Shares personal details', 'Spam or not about learning'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/** The fewest characters an answer or question needs. */
export const MIN_ANSWER = 10;

type Ids = readonly string[];
/** The posts this learner had already answered, joined, marked or saved when the page opened. */
const marked = (home: LearnerNetworkHome, k: keyof MyMarks): Ids => home.feed.filter((x) => x.mine?.[k]).map((x) => x.id);
const flipIn = (ids: Ids, id: string): Ids => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);

export function useLearnerNetwork(home: LearnerNetworkHome, ops?: NetworkOps) {
  const [tab, setTab] = useState<FeedTab>('for-me');
  const [answering, setAnswering] = useState<NetQuestion | null>(null);
  const [asking, setAsking] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [answered, setAnswered] = useState<Ids>(() => marked(home, 'answered'));
  const [joined, setJoined] = useState<Ids>(() => marked(home, 'joined'));
  const [helpful, setHelpful] = useState<Ids>(() => marked(home, 'helpful'));
  const [saved, setSaved] = useState<Ids>(() => marked(home, 'saved'));
  const [reporting, setReporting] = useState<string | null>(null);
  const [reported, setReported] = useState<Ids>([]);

  /** Flips an id on the page at once; real builds save it and flip it back if that fails. */
  const flip = (set: (f: (ids: Ids) => Ids) => void, id: string, on: boolean, save?: (id: string, on: boolean) => Promise<boolean>) => {
    set((ids) => flipIn(ids, id));
    void save?.(id, on).then((ok) => (ok ? undefined : set((ids) => flipIn(ids, id))));
  };

  const close = () => {
    setAnswering(null);
    setAsking(false);
    setDraft('');
  };

  return {
    home,
    tab,
    setTab,
    answering,
    asking,
    draft,
    setDraft,
    sending,
    canSend: draft.trim().length >= MIN_ANSWER && !sending,
    openAnswer: (q: NetQuestion) => {
      setDraft('');
      setAnswering(q);
    },
    openAsk: () => {
      setDraft('');
      setAsking(true);
    },
    close,
    /** Sends the open answer or question; the sample build only marks it sent. */
    send: async () => {
      const text = draft.trim();
      if (text.length < MIN_ANSWER) return;
      setSending(true);
      try {
        const q = answering;
        const ok = ops ? await (q ? ops.answer(q, text) : ops.ask(text)) : true;
        if (!ok) return;
        if (q) setAnswered((ids) => [...ids, q.id]);
        close();
      } finally {
        setSending(false);
      }
    },
    isAnswered: (id: string) => answered.includes(id),
    isJoined: (id: string) => joined.includes(id),
    join: (id: string) => {
      if (joined.includes(id)) return;
      flip(setJoined, id, true, ops ? (x) => ops.join(x) : undefined);
    },
    isHelpful: (id: string) => helpful.includes(id),
    toggleHelpful: (id: string) => flip(setHelpful, id, !helpful.includes(id), ops?.helpful),
    reporting,
    openReport: (id: string) => setReporting(id),
    closeReport: () => setReporting(null),
    /** Reports the open post; it leaves this learner's feed at once. */
    sendReport: async (reason: ReportReason) => {
      const id = reporting;
      if (!id) return;
      const ok = ops ? await ops.report(id, reason) : true;
      if (!ok) return;
      setReported((ids) => [...ids, id]);
      setReporting(null);
    },
    isReported: (id: string) => reported.includes(id),
    isSaved: (id: string) => saved.includes(id),
    toggleSave: (id: string) => flip(setSaved, id, !saved.includes(id), ops?.save),
  };
}

export type LearnerNetwork = ReturnType<typeof useLearnerNetwork>;
