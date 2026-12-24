/**
 * The design build's activity page: the sample ("Starting a School Business") as the page's view, with everything
 * the learner does kept on the page instead of sent. It answers as the Go API will, so the page is the same one.
 * `stage` puts the sample where each of Edwin's mockups shows it.
 */
import { useMemo, useState } from 'react';

import type { MockData } from '@/mock';

import { type ActivityActions, type ActivityView, type Answer, emptyDraft, type Message, type WorkDraft, type WorkFile } from './activity-page';

type Sample = MockData['learner']['activityPage'];

export type SampleStage = 'start' | 'part2' | 'submitted' | 'assessed';

export const stageOf = (text: string | undefined): SampleStage => (text === 'part2' || text === 'submitted' || text === 'assessed' ? text : 'start');

interface Kept {
  readonly stage: SampleStage;
  readonly draft: WorkDraft;
  readonly files: readonly WorkFile[];
  readonly answers: readonly Answer[];
  readonly posted: readonly Message[];
  readonly reflection: string;
  readonly saved: boolean;
}

const HERE = '/learn/assignments/activity';

function viewOf(sample: Sample, kept: Kept): ActivityView {
  const partOneIn = kept.stage !== 'start';
  const allIn = kept.stage === 'submitted' || kept.stage === 'assessed';
  const assessed = kept.stage === 'assessed';
  const here = `${HERE}/${sample.subjectKey}/${sample.id}`;
  const talk = sample.discussion;
  const closed = kept.stage === 'part2' ? 'Discussion opens after submission' : '';
  // Before the second part opens nobody has discussed it yet, so the thread starts empty.
  const messages = allIn ? [...talk.messages.map((m): Message => ({ ...m, file: m.file ? { name: m.file, href: '' } : null, replies: m.replies.map((r) => ({ ...r, file: null, replies: [] })) })), ...kept.posted] : kept.posted;
  return {
    ref: sample.id,
    subjectKey: sample.subjectKey,
    subject: sample.subject,
    kind: sample.kind,
    level: sample.level,
    title: sample.title,
    topic: sample.topic,
    minutes: sample.minutes,
    marks: sample.marks,
    dueAt: sample.due,
    art: sample.art,
    status: assessed ? 'assessed' : allIn ? 'submitted' : 'in_progress',
    editable: !partOneIn,
    savedAt: kept.saved ? new Date().toISOString() : null,
    situation: sample.situation,
    outcomes: sample.outcomes,
    criteria: sample.criteria,
    steps: sample.steps,
    tasks: sample.tasks,
    draft: kept.draft,
    files: kept.files,
    partOneIn,
    hasPartTwo: true,
    partTwo: partOneIn ? { ...sample.partTwo, answers: kept.answers, handedIn: allIn } : null,
    teacher: sample.teacher,
    squad: { slug: sample.squad.slug, name: sample.squad.name, members: sample.squad.members.length, faces: sample.squad.members.map((m) => m.face), optional: assessed },
    discussion: {
      closed,
      online: talk.online,
      pinned: allIn ? talk.pinned : null,
      messages,
      members: sample.squad.members,
      live: allIn ? { ...talk.live, href: '/learn/live' } : null,
      resources: talk.resources.map((r, i) => ({ ...r, href: [`${here}?tab=activity`, '/learn/library', '/learn/lessons'][i] ?? '' })),
      nextStep: allIn ? talk.nextStep : '',
    },
    results: assessed ? { ...sample.results, breakdown: sample.results.breakdown.map((row) => ({ ...row, level: '' })), reflection: kept.reflection } : null,
    followUp: assessed
      ? {
          ...sample.followUp,
          items: sample.followUp.items.map((item) => ({ ...item, href: item.state === 'locked' ? '' : '/learn/lessons' })),
          extras: sample.followUp.extras.map((extra, i) => ({ ...extra, href: i === 0 ? '/learn/library' : '/learn/lessons' })),
        }
      : null,
  };
}

/** The draft the mockup of a stage shows: on the first step at the start, complete once Part 1 is in. */
function draftAt(sample: Sample, stage: SampleStage): WorkDraft {
  const blank = emptyDraft(sample.tasks.length);
  if (stage === 'start') return blank;
  return {
    step: 'reflect',
    understand: { task: 'Work out whether maize or beans earns the club more from UGX 400,000, and recommend one.', information: 'UGX 400,000 for stock and transport; whole bags only; demand of 5 bags of maize and 3 of beans.' },
    plan: { strategies: ['table', 'compare'], why: 'A table keeps the two businesses side by side.', steps: ['Find the cost of one bag with transport.', 'Find how many bags the budget and the demand allow.', 'Compare profit and percentage profit.'], prediction: 'Beans earn more per bag, so beans may win.' },
    solve: {
      answers: ['Maize: 85,000 per bag. Beans: 110,000 per bag.', 'Maize: 4 bags (340,000). Beans: 3 bags (330,000).', 'Maize: 400,000 − 340,000 = 60,000. Beans: 390,000 − 330,000 = 60,000.', 'Maize: 60,000 ÷ 340,000 = 17.6%. Beans: 60,000 ÷ 330,000 = 18.2%.', 'Beans: the same profit from less money spent.'],
      changes: [],
      checks: ['units', 'calculations'],
    },
    reflect: { sense: 'Yes. Neither option spends more than UGX 400,000.', assumptions: 'Every bag is sold at the selling price.' },
  };
}

export function useSampleActivity(sample: Sample, stage: SampleStage): { view: ActivityView; actions: ActivityActions } {
  const [kept, setKept] = useState<Kept>(() => ({ stage, draft: draftAt(sample, stage), files: [], answers: [], posted: [], reflection: '', saved: true }));
  const actions = useMemo<ActivityActions>(
    () => ({
      save: async (draft) => setKept((k) => ({ ...k, draft, saved: true })),
      handIn: async (draft) => setKept((k) => ({ ...k, draft, stage: 'part2' })),
      savePartTwo: async (answers) => setKept((k) => ({ ...k, answers })),
      handInPartTwo: async (answers) => setKept((k) => ({ ...k, answers, stage: 'submitted' })),
      reflect: async (reflection) => setKept((k) => ({ ...k, reflection })),
      post: async (text, replyTo) =>
        setKept((k) => {
          const mine: Message = { id: Date.now(), author: 'You', face: null, teacher: false, time: 'Just now', text: replyTo === null ? text : `↩ ${text}`, file: null, replies: [] };
          return { ...k, posted: [...k.posted, mine] };
        }),
      attach: async (where, from) => setKept((k) => ({ ...k, files: [...k.files, { id: Date.now(), where, name: from === 'camera' ? 'Photo of my working.jpg' : 'My working.pdf' }] })),
      removeFile: async (id) => setKept((k) => ({ ...k, files: k.files.filter((f) => f.id !== id) })),
      reportProblem: async () => undefined,
      reportResource: async () => undefined,
      teacherHref: '/messages/new',
    }),
    [],
  );
  const view = useMemo(() => viewOf(sample, kept), [sample, kept]);
  return { view, actions };
}
