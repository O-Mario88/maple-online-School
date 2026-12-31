/**
 * The design build's activity page: the sample ("Starting a School Business") as the page's view, with everything
 * the learner does kept on the page instead of sent. It answers as the Go API will, so the page is the same one.
 * `stage` puts the sample where each of Edwin's mockups shows it.
 */
import { useMemo, useState } from 'react';

import type { MockData } from '@/mock';

import { type ActivityActions, type ActivityView, type Answer, emptyDraft, FULL_SUPPORT, type Message, type WorkDraft, type WorkFile } from './activity-page';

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
    situation: { ...sample.situation, given: '', output: '', materials: '' },
    outcomes: sample.outcomes,
    criteria: sample.criteria,
    steps: sample.steps,
    support: { ...FULL_SUPPORT, files: ['information', 'answers', 'discussion'] },
    tasks: sample.tasks,
    taskResources: [],
    draft: kept.draft,
    files: kept.files,
    partOneIn,
    hasPartTwo: true,
    partTwo: partOneIn ? { ...sample.partTwo, change: { ...sample.partTwo.change, showPercent: true }, answers: kept.answers, handedIn: allIn } : null,
    teacher: sample.teacher,
    squad: { slug: sample.squad.slug, name: sample.squad.name, members: sample.squad.members.length, faces: sample.squad.members.map((m) => m.face), optional: assessed },
    discussion: {
      closed,
      writeClosed: '',
      waiting: null,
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

/** The draft the mockup of a stage shows: on the first step at the start, the sample's work once Part 1 is in. */
function draftAt(sample: Sample, stage: SampleStage): WorkDraft {
  return stage === 'start' ? emptyDraft(sample.tasks.length) : sample.work;
}

/** The second part's answers at a stage: the sample's once it is handed in, none while it is being written. */
const answersAt = (sample: Sample, stage: SampleStage): readonly Answer[] => (stage === 'submitted' || stage === 'assessed' ? sample.partTwo.answers : []);

export function useSampleActivity(sample: Sample, stage: SampleStage): { view: ActivityView; actions: ActivityActions } {
  const [kept, setKept] = useState<Kept>(() => ({ stage, draft: draftAt(sample, stage), files: [], answers: answersAt(sample, stage), posted: [], reflection: '', saved: true }));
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
      attach: async (where, from) => setKept((k) => ({ ...k, files: [...k.files, { id: Date.now(), where, name: from === 'camera' ? 'Photo of my working.jpg' : 'My working.pdf', path: '' }] })),
      removeFile: async (id) => setKept((k) => ({ ...k, files: k.files.filter((f) => f.id !== id) })),
      openFile: null,
      reportProblem: async () => undefined,
      reportResource: async () => undefined,
      openedStudy: () => undefined,
      teacherHref: '/messages/new',
    }),
    [],
  );
  const view = useMemo(() => viewOf(sample, kept), [sample, kept]);
  return { view, actions };
}
