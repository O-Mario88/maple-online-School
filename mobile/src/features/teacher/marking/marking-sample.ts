/**
 * The marking workspace's sample as the page draws it, for the design build. What the teacher does is kept for the
 * visit: a mark on a line, a comment, an assessment, a correction (a new version beside the old one, never in its
 * place), a follow-up set, moved or cancelled. Nothing here is read by a real build.
 */
import { useMemo, useState } from 'react';

import { saveCsv } from '@/lib/files/save-csv';
import { csv } from '@/lib/files/csv';
import type { mock } from '@/mock';

import {
  type AssessmentView,
  type FollowUp,
  type HistoryEvent,
  type LearnerWork,
  type Level,
  type MarkingActions,
  type MarkingView,
  nextMark,
  type QueueRow,
  statusOf,
  totalOf,
  type WorkingLine,
} from './marking-page';

type Sample = typeof mock.teacher.markingWorkspace;

/** `assessed` is the mockup's screen; `improved` is the same learner once the follow-up plan is done and reassessed. */
export type MarkingStage = 'assessed' | 'improved';

export function stageOf(raw: string | string[] | undefined): MarkingStage {
  return raw === 'improved' ? 'improved' : 'assessed';
}

interface Kept {
  readonly open: string;
  readonly lines: Readonly<Record<string, Pick<WorkingLine, 'highlighted' | 'mark' | 'comments'>>>;
  /** Assessments the teacher made or corrected this visit, by learner; the last is the one that stands. */
  readonly assessments: Readonly<Record<string, readonly AssessmentView[]>>;
  readonly returned: readonly string[];
  readonly followUps: readonly FollowUp[];
  readonly history: readonly HistoryEvent[];
  readonly decision: string;
}

/** The order marks come off a full score in the sample, so every marked learner's criteria add up to their score. */
const DROP_ORDER = [2, 4, 5, 2, 3, 1, 2, 0, 3, 1, 2, 4, 5, 2, 0, 3, 1, 0, 2, 3] as const;

function marksFor(sample: Sample, score: number): readonly number[] {
  const marks = sample.assessment.criteria.map((c) => c.max as number);
  let left = sample.marks - score;
  for (const at of DROP_ORDER) {
    if (left <= 0) break;
    if (marks[at] > 0) {
      marks[at] -= 1;
      left -= 1;
    }
  }
  return marks;
}

/** Filler for the sample's other learners only: a real level is the teacher's and is never worked out from marks. */
const sampleLevel = (marks: number, max: number): Level => (marks === max ? 'demonstrating' : marks * 2 >= max ? 'developing' : 'further_practice');

function firstAssessment(sample: Sample, row: QueueRow, first: boolean): AssessmentView | null {
  const a = sample.assessment;
  if (row.score === null) {
    // Work with a suggestion ready opens with it beside empty marks; other work opens unmarked.
    if (row.status !== 'ai_ready') return null;
    return { version: 0, released: false, aiReviewed: false, criteria: a.criteria.map((c) => ({ name: c.name, max: c.max, suggested: c.suggested, marks: null, level: null, outcome: c.outcome })), feedback: '', assessedBy: '', observations: a.observations };
  }
  const marks = first ? a.criteria.map((c) => c.marks as number) : marksFor(sample, row.score);
  return {
    version: a.version,
    released: a.released,
    aiReviewed: a.aiReviewed,
    criteria: a.criteria.map((c, i) => ({ name: c.name, max: c.max, suggested: first ? c.suggested : marks[i], marks: marks[i], level: first ? c.level : sampleLevel(marks[i], c.max), outcome: c.outcome })),
    feedback: first ? a.feedback : '',
    assessedBy: sample.teacher,
    observations: first ? a.observations : null,
  };
}

function queueOf(sample: Sample, kept: Kept): readonly QueueRow[] {
  return sample.learners.map((l) => {
    const made = kept.assessments[l.id]?.at(-1);
    const score = made ? totalOf(made.criteria.map((c) => c.marks)) : l.score;
    const status = kept.returned.includes(l.id) ? 'returned' : made?.released && l.status !== 'follow_up' ? 'assessed' : l.status;
    return { id: l.id, name: l.name, face: l.face, status, score, max: sample.marks, submitted: l.submitted || null };
  });
}

function workOf(sample: Sample, kept: Kept, stage: MarkingStage, queue: readonly QueueRow[]): LearnerWork | null {
  const row = queue.find((r) => r.id === kept.open);
  if (!row) return null;
  const first = row.id === sample.learners[0].id;
  if (row.status === 'missing') {
    return { row, submission: null, assessment: null, competencies: [], skills: [], independence: null, followUps: [], plan: null, improvement: null, decision: '', history: [] };
  }
  const s = sample.submission;
  const original = sample.learners.find((l) => l.id === row.id);
  const assessment = kept.assessments[row.id]?.at(-1) ?? (original ? firstAssessment(sample, { ...row, score: original.score, status: original.status }, first) : null);
  const marked = assessment !== null && assessment.released;
  return {
    row,
    submission: {
      attempt: row.status === 'resubmitted' ? 2 : s.attempt,
      understanding: s.understanding,
      plan: s.plan,
      working: {
        table: { columns: s.working.table.columns, rows: s.working.table.rows },
        lines: s.working.lines.map((l) => {
          const now = kept.lines[`${row.id}:${l.id}`];
          const label = `${row.name.split(' ')[0]}’s ${l.label}`;
          return { id: l.id, heading: label, label, text: l.text, highlighted: now ? now.highlighted : first, mark: now?.mark ?? null, comments: now ? now.comments : first ? l.comments : [] };
        }),
        notebook: s.working.notebook,
      },
      reflection: s.reflection,
      partTwo: s.partTwo,
      evidence: s.evidence,
    },
    assessment,
    competencies: marked ? sample.competencies : [],
    skills: marked ? sample.skills : [],
    independence: sample.independence,
    followUps: first ? kept.followUps : [],
    plan: marked ? sample.followUpPlan : null,
    improvement: first && stage === 'improved' ? sample.improvement : null,
    decision: first ? kept.decision : '',
    history: first ? kept.history : row.submitted ? [{ date: row.submitted, event: 'Assignment submitted', by: row.name }] : [],
  };
}

const short = (teacher: string) => teacher.split(' ').filter((_, i, all) => i === 0 || i === all.length - 1).join(' ');

export function useSampleMarking(sample: Sample, stage: MarkingStage): { view: MarkingView; actions: MarkingActions } {
  const [kept, setKept] = useState<Kept>(() => ({
    open: sample.learners[0].id,
    lines: {},
    assessments: {},
    returned: [],
    followUps: stage === 'improved' ? sample.followUpsDone : sample.followUps,
    history: stage === 'improved' ? [...sample.history, ...sample.historyDone] : sample.history,
    decision: '',
  }));
  const queue = useMemo(() => queueOf(sample, kept), [sample, kept]);
  const view = useMemo<MarkingView>(
    () => ({
      id: sample.id,
      title: sample.title,
      classLabel: sample.classLabel,
      subject: sample.subject,
      topic: sample.topic,
      kind: sample.kind,
      marks: sample.marks,
      mode: sample.mode,
      guidance: sample.guidance,
      art: sample.art,
      guide: sample.guide,
      queue,
      open: workOf(sample, kept, stage, queue),
    }),
    [sample, kept, stage, queue],
  );
  const actions = useMemo<MarkingActions>(() => {
    const by = short(sample.teacher);
    const line = (k: Kept, id: string) => {
      const key = `${k.open}:${id}`;
      const first = k.open === sample.learners[0].id;
      const from = sample.submission.working.lines.find((l) => l.id === id);
      return { key, now: k.lines[key] ?? { highlighted: first, mark: null, comments: first && from ? from.comments : [] } };
    };
    const log = (k: Kept, event: string): readonly HistoryEvent[] => (k.open === sample.learners[0].id ? [...k.history, { date: sample.today, event, by }] : k.history);
    return {
      open: (learner) => setKept((k) => ({ ...k, open: learner })),
      highlight: (id) =>
        setKept((k) => {
          const { key, now } = line(k, id);
          return { ...k, lines: { ...k.lines, [key]: { ...now, highlighted: !now.highlighted } } };
        }),
      mark: (id) =>
        setKept((k) => {
          const { key, now } = line(k, id);
          return { ...k, lines: { ...k.lines, [key]: { ...now, mark: nextMark(now.mark) } } };
        }),
      comment: async (id, text) =>
        setKept((k) => {
          const { key, now } = line(k, id);
          return { ...k, lines: { ...k.lines, [key]: { ...now, comments: [...now.comments, text] } } };
        }),
      assess: async ({ marks, levels, feedback, outcome }) =>
        setKept((k) => {
          const criteria = sample.assessment.criteria.map((c, i) => ({ name: c.name, max: c.max, suggested: null, marks: marks[i], level: levels[i], outcome: c.outcome }));
          if (outcome === 'returned') return { ...k, returned: [...k.returned, k.open], history: log(k, 'Returned for improvement') };
          const made: AssessmentView = { version: 1, released: true, aiReviewed: false, criteria, feedback, assessedBy: sample.teacher, observations: null };
          return { ...k, assessments: { ...k.assessments, [k.open]: [made] }, history: log(k, `Assessment confirmed — ${totalOf(marks)}/${sample.marks}`) };
        }),
      correct: async ({ marks, levels, explanation }) =>
        setKept((k) => {
          const queueNow = queueOf(sample, k);
          const before = workOf(sample, k, stage, queueNow)?.assessment;
          if (!before) return k;
          const made: AssessmentView = { ...before, version: before.version + 1, criteria: before.criteria.map((c, i) => ({ ...c, marks: marks[i], level: levels[i] })), assessedBy: sample.teacher };
          const earlier = k.assessments[k.open] ?? [before];
          const events = [...log(k, `Assessment corrected — ${totalOf(marks)}/${sample.marks}: ${explanation}`)];
          const withRecalc = k.open === sample.learners[0].id ? [...events, { date: sample.today, event: 'Recommendations recalculated', by: 'Maple' }] : events;
          return { ...k, assessments: { ...k.assessments, [k.open]: [...earlier, made] }, history: withRecalc };
        }),
      schedule: async (input) =>
        setKept((k) => {
          const chosen = sample.followUpPlan.resources.filter((r) => input.resources.includes(r.id));
          const added: FollowUp[] = chosen
            .filter((r) => !k.followUps.some((f) => f.title === r.title))
            .map((r) => ({ id: `new-${r.id}`, title: r.title, kind: r.kind, due: r.kind === 'Independent reassessment' ? input.reassessment : input.deadline, status: 'scheduled' }));
          const retention: FollowUp[] = input.retention && !k.followUps.some((f) => f.kind === 'Retention assessment') ? [{ id: 'new-retention', title: 'Retention review', kind: 'Retention assessment', due: input.retention, status: 'upcoming' }] : [];
          return { ...k, followUps: [...k.followUps, ...added, ...retention], history: log(k, 'Follow-up assigned') };
        }),
      reschedule: async (id, due) => setKept((k) => ({ ...k, followUps: k.followUps.map((f) => (f.id === id ? { ...f, due } : f)), history: log(k, 'Follow-up rescheduled') })),
      cancel: async (id, { scope, reason }) =>
        setKept((k) => ({
          ...k,
          followUps: k.followUps.map((f) => (f.id === id || (scope === 'plan' && (f.status === 'scheduled' || f.status === 'upcoming' || f.status === 'in_progress')) ? { ...f, status: 'cancelled' } : f)),
          history: log(k, `Follow-up cancelled: ${reason}`),
        })),
      saveDraft: null,
      draftFeedback: async () => {
        const seen = sample.assessment.observations;
        return `You did well here: ${seen.strengths[0].toLowerCase().replace(/\.$/, '')}. Next, work on this: ${seen.difficulties[0].toLowerCase().replace(/\.$/, '')}.`;
      },
      decide: async (decision) => setKept((k) => ({ ...k, decision, history: log(k, decision) })),
      exportResults: () =>
        saveCsv(
          `${sample.id}-results.csv`,
          csv([['Learner', 'Status', 'Score', 'Out of'], ...queueOf(sample, kept).map((r) => [r.name, statusOf(r.status).label, r.score ?? '', r.max])]),
        ),
    };
  }, [sample, stage, kept]);
  return { view, actions };
}
