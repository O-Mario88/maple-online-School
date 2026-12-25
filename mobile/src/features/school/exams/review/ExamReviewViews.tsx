/**
 * School admin › Application review (Edwin's School Connect mockup 16, approved 19 Dec 2026): the candidates who sent
 * their applications to the centre, and the one being reviewed with their documents and guardian's consent.
 */
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Space } from '@/constants/maple';
import { ExamFrame } from '@/features/school/exams/ExamFrame';
import type { Saved } from '@/features/school/exams/form';
import type { AdminMe } from '@/features/school/kit/AdminKit';
import type { MockData } from '@/mock';

import { CandidatePanel } from './CandidatePanel';
import { adaptCandidate, adaptQueue, type Correction, type ExamReviewInput, type ReviewApplication, type ReviewDocument } from './examReview';
import { FilterBar, QueueCard, type ReviewFilters } from './ReviewQueueCard';
import { ConsentSheet, CorrectionSheet, FormDetailsSheet, type Invitation, InviteSheet } from './ReviewSheets';

export const EXAM_REVIEW_TITLE = 'Examination applications';
export const FIRST_FILTERS: ReviewFilters = { category: 'private', queue: 'pending', page: 1 };

export interface ExamReviewLive {
  filters: ReviewFilters;
  filter: (f: Partial<ReviewFilters>) => void;
  refresh: () => Promise<void>;
  /** The candidate opened; without one a wide page shows the first of the list. */
  picked: number | null;
  pick: (id: number | null) => void;
  /** The candidate opened when they aren't on this page of the queue. */
  other: ReviewApplication | null;
  view: (app: ReviewApplication, d: ReviewDocument) => void;
  correct: (app: number, c: Correction) => Saved;
  decline: (app: number, reason: string) => Saved;
  invite: (app: number, i: Invitation) => Saved;
}

type Admin = { me: AdminMe; examReview: Pick<MockData['schoolAdmin']['examReview'], 'queue'> };

interface PageProps {
  a: { me: AdminMe; examReview: { queue: ExamReviewInput } };
  live?: ExamReviewLive;
  phone?: boolean;
}

type Open = 'form' | 'consent' | 'correct' | 'invite';
const SAVED: Saved = Promise.resolve('');

function Body({ a, live, phone }: PageProps) {
  const { queue } = a.examReview;
  const [local, setLocal] = useState<number | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const filters = live?.filters ?? FIRST_FILTERS;
  const picked = live ? live.picked : local;
  const pick = live?.pick ?? setLocal;
  const page = useMemo(() => adaptQueue(queue, { category: filters.category, queue: filters.queue }), [queue, filters.category, filters.queue]);
  const app = picked === null ? (phone ? undefined : queue.results[0]) : (queue.results.find((r) => r.id === picked) ?? live?.other ?? undefined);
  const candidate = useMemo(() => (app ? adaptCandidate(app, queue) : null), [app, queue]);
  const close = () => setOpen(null);
  const onView = (d: ReviewDocument) => {
    if (d.kind === 'file') return app && live?.view(app, d);
    return setOpen(d.kind);
  };
  const filter = live?.filter ?? (() => undefined);
  const panel =
    app && candidate ? (
      <CandidatePanel c={candidate} phone={phone} onView={onView} onCorrect={() => setOpen('correct')} onInvite={() => setOpen('invite')} onBack={phone ? () => pick(null) : undefined} />
    ) : null;
  return (
    <ExamFrame me={a.me} phone={phone} here={EXAM_REVIEW_TITLE} title={page.title} subtitle={page.subtitle}>
      {phone && panel ? null : <FilterBar page={page} filters={filters} onFilter={filter} onRefresh={live?.refresh ?? (() => Promise.resolve())} phone={phone} />}
      {phone ? (
        (panel ?? <QueueCard page={page} open={null} onOpen={pick} onPage={(n) => filter({ page: n })} phone />)
      ) : (
        <View style={s.columns}>
          <View style={s.queue}>
            <QueueCard page={page} open={app?.id ?? null} onOpen={pick} onPage={(n) => filter({ page: n })} />
          </View>
          {panel ? <View style={s.panel}>{panel}</View> : null}
        </View>
      )}
      {candidate && open === 'form' ? <FormDetailsSheet c={candidate} onClose={close} /> : null}
      {candidate && open === 'consent' ? <ConsentSheet c={candidate} onClose={close} /> : null}
      {candidate && open === 'correct' ? (
        <CorrectionSheet c={candidate} onSave={(v) => live?.correct(candidate.id, v) ?? SAVED} onDecline={(reason) => live?.decline(candidate.id, reason) ?? SAVED} onClose={close} />
      ) : null}
      {candidate && open === 'invite' ? <InviteSheet c={candidate} onSave={(v) => live?.invite(candidate.id, v) ?? SAVED} onClose={close} /> : null}
    </ExamFrame>
  );
}

export function ExamReviewDesk({ a, live }: { a: Admin; live?: ExamReviewLive }) {
  return <Body a={a} live={live} />;
}

export function ExamReviewPhone({ a, live }: { a: Admin; live?: ExamReviewLive }) {
  return <Body a={a} live={live} phone />;
}

const s = StyleSheet.create({
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
  queue: { flex: 55, minWidth: 0 },
  panel: { flex: 45, minWidth: 0 },
});
