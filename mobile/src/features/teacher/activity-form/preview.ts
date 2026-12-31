/**
 * The draft as the learner's activity page takes it, so "Preview as learner" is the learner's own page and not a
 * drawing of it. Expected responses, marking results and misconceptions have no place in that shape, and never enter it.
 */
import type { Picture } from '@/components/picture';
import { type ActivityView, emptyDraft as emptyWork, fileBoxes, type PartTwo as LearnerPartTwo, promptLine, type Question, type Support } from '@/features/learner/activity/activity-page';
import { parseDay } from '@/lib/format/dates';

import { type Draft, type FormLists, type FormQuestion, labelOf, STEPS, totalMarks, whole } from './form-page';
import { sourceShown } from './source-page';

const figure = (text: string): number => Number(text.replace(/,/g, ''));

function questionOf(q: FormQuestion): Question {
  if (q.kind === 'figures') return { kind: 'figures', prompt: q.prompt, fields: q.parts.map((label, i) => ({ key: `f${i + 1}`, label })) };
  if (q.kind === 'choice') return { kind: 'choice', prompt: q.prompt, options: q.parts, placeholder: 'Say why...' };
  return { kind: 'text', prompt: q.prompt, placeholder: 'Write your answer...' };
}

function partTwoOf(draft: Draft): LearnerPartTwo {
  const { title, intro, change, questions } = draft.partTwo;
  const [from, to] = [figure(change.from), figure(change.to)];
  const changed = change.label.trim() !== '' && change.from.trim() !== '' && change.to.trim() !== '' && Number.isFinite(from) && Number.isFinite(to);
  return { title, intro, change: changed ? { picture: null, label: change.label, currency: change.currency, from, to, showPercent: draft.partTwo.showPercent } : null, heading: 'Revisit your decision', questions: questions.filter((q) => q.prompt.trim()).map(questionOf), answers: [], handedIn: false, tableNote: 'Before the change' };
}

/** Whether the mode puts the step's prompts in front of a learner. */
const prompted = (draft: Draft): boolean => draft.guidance.mode !== 'none' && draft.guidance.mode !== 'exam';

function supportOf(draft: Draft): Support {
  const { mode, steps, strategies, explainStrategy, checks } = draft.guidance;
  const written = draft.tasks.filter((t) => t.text.trim());
  const exam = mode === 'exam';
  return { exam, folded: mode === 'light', strategies: exam ? [] : strategies, explainStrategy: !exam && explainStrategy, checks: exam ? [] : checks, taskPrompts: prompted(draft) ? written.map((t) => t.prompt) : [], required: STEPS.map((s) => s.key).filter((k) => steps[k].required), files: fileBoxes((k) => steps[k].photos) };
}

export function previewOf(draft: Draft, lists: FormLists, art: Picture | null, partOneIn: boolean): ActivityView {
  const due = parseDay(draft.settings.due);
  const tasks = draft.tasks.map((t) => t.text).filter((t) => t.trim());
  return {
    ref: 'preview',
    subjectKey: draft.subject,
    subject: labelOf(lists.subjects, draft.subject),
    kind: labelOf(lists.types, draft.type),
    level: [labelOf(lists.classes, draft.classId), labelOf(lists.subjects, draft.subject)].filter(Boolean).join(' '),
    title: draft.title || 'Untitled activity',
    topic: labelOf(lists.topics, draft.topic),
    minutes: whole(draft.minutes, 1, 10080),
    marks: totalMarks(draft) || null,
    dueAt: 'day' in due ? due.day : null,
    art,
    status: partOneIn ? 'in_progress' : 'not_started',
    editable: !partOneIn,
    savedAt: null,
    situation: {
      text: draft.situation,
      table: draft.table ? { title: 'Item', columns: draft.table.columns.map((label) => ({ label, picture: null })), rows: draft.table.rows.map((r) => ({ label: r.label, short: r.label, cells: r.cells.map((text) => ({ text })) })) } : null,
      given: '',
      output: '',
      materials: '',
      source: sourceShown(draft, lists),
    },
    outcomes: lists.outcomes.filter((o) => draft.outcomes.includes(o.key)).map((o) => o.label),
    criteria: draft.criteria.filter((c) => c.part !== 'two' || draft.partTwo.on).map((c) => ({ name: c.name, marks: whole(c.marks, 1, 100), look: c.look })),
    steps: STEPS.map(({ key, label }) => ({ key, label, prompt: prompted(draft) ? promptLine(key, draft.guidance.steps[key].prompts) : '' })),
    support: supportOf(draft),
    tasks,
    taskResources: draft.tasks.filter((t) => t.text.trim()).map((t) => (t.resource ? { title: labelOf(lists.resources, t.resource), href: '' } : null)),
    draft: emptyWork(tasks.length),
    files: [],
    partOneIn,
    hasPartTwo: draft.partTwo.on,
    partTwo: draft.partTwo.on && partOneIn ? partTwoOf(draft) : null,
    teacher: null,
    squad: null,
    discussion: null,
    results: null,
    followUp: null,
  };
}
