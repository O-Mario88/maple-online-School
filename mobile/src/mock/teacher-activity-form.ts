/**
 * Sample data for the teacher's activity form, from Edwin's specification and mockup of 24 Dec 2026: "Starting a
 * School Business" as the teacher writes it. What a learner sees of it (tasks, table, criteria, Part 2) is the learner's
 * activity page's own sample, so the two cannot disagree; the class, its learners and its squads are the marking and
 * squads pages' samples. The marking figures are checked: beans at 115,000 a bag cost 345,000, sell for 390,000 and
 * earn 45,000, which is 13.04%, while maize still earns 60,000.
 */
import { activityPage } from './learner-activity';
import { markingWorkspace } from './teacher-marking';
import { studySquads } from './teacher-squads';

const OUTCOMES = [
  { key: 'o1', label: 'Identify business expenditure', verified: true },
  { key: 'o2', label: 'Calculate total business costs', verified: true },
  { key: 'o3', label: 'Calculate percentage profit', verified: true },
  { key: 'o4', label: 'Compare alternative investments', verified: true },
];

/** The outcome each task asks for, and the prompt that goes with it in Solve. */
const TASKS = [
  { outcome: 'o1', prompt: 'Have you considered all relevant expenses?' },
  { outcome: 'o2', prompt: 'Which limit do you reach first?' },
  { outcome: 'o2', prompt: 'What is the difference between expenditure and revenue?' },
  { outcome: 'o3', prompt: 'Which amount should be your basis of comparison?' },
  { outcome: 'o4', prompt: 'What evidence supports your decision?' },
];

const CRITERIA = [
  { id: 'c1', part: 'understand', outcome: '', levels: ['Restates the question without its limits.', 'Names the budget but misses transport or demand.', 'Names the budget, transport and demand for each product.'] },
  { id: 'c2', part: 'plan', outcome: 'o4', levels: ['No method is given.', 'A method that covers one product only.', 'A method that compares both products fairly.'] },
  { id: 'c3', part: 'solve', outcome: 'o3', levels: ['Costs leave out transport.', 'Costs and profit are right; the percentage is not.', 'Costs, revenue, profit and percentage are right.'] },
  { id: 'c4', part: 'solve', outcome: 'o4', levels: ['A choice with no reason.', 'A reason that does not use the figures.', 'A choice the figures support.'] },
  { id: 'c5', part: 'reflect', outcome: '', levels: ['No assumption is named.', 'An assumption is named without its effect.', 'Says what was assumed and how it could change the answer.'] },
  { id: 'c6', part: 'two', outcome: 'o4', levels: ['The first answer is repeated.', 'The new cost is used but the choice is not checked.', 'The new figures are right and the choice is checked again.'] },
] as const;

const ugx = (cell: { amount?: number; currency?: string; text?: string }): string => cell.text ?? `${cell.currency} ${cell.amount?.toLocaleString('en-US')}`;
const { table } = activityPage.situation;
const two = activityPage.partTwo;

export const activityForm = {
  art: activityPage.art,
  lists: {
    types: [
      { key: 'integration', label: 'Activity of Integration' },
      { key: 'assignment', label: 'Assignment' },
      { key: 'exercise', label: 'Exercise' },
      { key: 'project', label: 'Project' },
      { key: 'practical', label: 'Practical' },
      { key: 'research', label: 'Research activity' },
      { key: 'case_study', label: 'Case study' },
      { key: 'book_report', label: 'Book report' },
      { key: 'video', label: 'Video-based activity' },
      { key: 'past_paper', label: 'Past-paper practice' },
      { key: 'group_assignment', label: 'Group assignment' },
      { key: 'group_project', label: 'Group project' },
    ],
    classes: [
      { key: 's1-east', label: 'Senior 1 East', programme: 'Uganda · Lower Secondary' },
      { key: 's1-west', label: 'Senior 1 West', programme: 'Uganda · Lower Secondary' },
    ],
    subjects: [{ key: 'mathematics', label: 'Mathematics' }],
    topics: studySquads.roster.topics.map((t) => ({ key: t.name, label: t.name, term: 'Term 3' })),
    subtopics: [
      { key: 'profit-loss', label: 'Profit and Loss' },
      { key: 'percentage-profit', label: 'Percentage Profit' },
    ],
    outcomes: OUTCOMES,
    skills: [
      { key: 'thinking', label: 'Critical thinking and problem-solving', suggested: true },
      { key: 'creativity', label: 'Creativity and innovation', suggested: false },
      { key: 'communication', label: 'Communication', suggested: true },
      { key: 'self-directed', label: 'Co-operation and self-directed learning', suggested: false },
      { key: 'maths', label: 'Mathematical computations and ICT proficiency', suggested: true },
    ],
    evidence: [
      { key: 'written_report', label: 'Written explanation' },
      { key: 'data_calculations', label: 'Calculations' },
      { key: 'comparison_table', label: 'Comparison table' },
      { key: 'recommended_solution', label: 'Recommended solution' },
      { key: 'photograph', label: 'Photograph' },
      { key: 'video', label: 'Video demonstration' },
      { key: 'voice', label: 'Voice explanation' },
      { key: 'presentation', label: 'Presentation' },
      { key: 'research_report', label: 'Research report' },
    ],
    squads: studySquads.squads.map((s) => ({ key: s.id, label: s.name })),
    learners: markingWorkspace.learners.map((l) => ({ key: l.id, label: l.name, face: l.face })),
    resources: [
      { key: 'notes', label: 'Business Arithmetic, pages 42–47' },
      { key: 'video', label: 'Understanding Percentage Profit (video)' },
    ],
    books: [{ key: 'book', label: 'Senior 1 Mathematics Learner’s Book' }],
    videos: [{ key: 'video', label: 'Understanding Percentage Profit' }],
    followUpTasks: [{ key: 'printing', label: 'Comparing Printing Suppliers', meta: '15 minutes · 10 marks · no guidance' }],
  },
  draft: {
    title: activityPage.title,
    type: 'integration',
    classId: 's1-east',
    subject: 'mathematics',
    topic: activityPage.topic,
    subtopic: 'profit-loss',
    minutes: String(activityPage.minutes),
    difficulty: 'intermediate',
    participation: 'individual',
    source: { item: '', chapter: '', span: '' },
    outcomes: ['o1', 'o2', 'o3', 'o4'],
    skills: ['thinking', 'communication', 'maths'],
    situation: activityPage.situation.text,
    table: { columns: table.columns.map((c) => c.label), rows: table.rows.map((r) => ({ label: r.label, cells: r.cells.map(ugx) })) },
    tasks: activityPage.tasks.map((text, i) => ({ id: `t${i + 1}`, text, ...TASKS[i], resource: i === 3 ? 'notes' : '' })),
    evidence: ['written_report', 'data_calculations', 'comparison_table', 'recommended_solution'],
    guidance: {
      mode: 'guided',
      steps: {
        understand: { prompts: ['What are you being asked to do?', 'Which costs and limits matter?'], required: true, photos: true, expected: 'Identify the budget, transport costs and demand for each product.' },
        plan: { prompts: ['Why have you chosen this method?', 'What do you expect to discover?'], required: true, photos: true, expected: 'A table or another method that compares the cost, sales and profit of both products.' },
        solve: { prompts: [], required: true, photos: true, expected: 'Maize: 4 bags cost 340,000 and earn 60,000. Beans: 3 bags cost 330,000 and earn 60,000.' },
        reflect: { prompts: ['Does your answer make sense?', 'What assumptions have you made?'], required: false, photos: false, expected: 'Says that every bag must be sold for the profit to hold.' },
      },
      strategies: ['table', 'parts', 'compare', 'own'],
      explainStrategy: true,
      checks: ['answered', 'reasoning', 'calculations', 'units', 'sense'],
      afterMarking: activityPage.results.reflectionPrompt,
    },
    partTwo: {
      on: true,
      title: two.title,
      challenge: 'condition',
      minutes: '10',
      intro: two.intro,
      change: { label: 'Transport for beans', currency: two.change.currency, from: '10,000', to: '15,000', per: 'per bag' },
      showPercent: true,
      questions: two.questions.map((q, i) => ({ id: `q${i + 1}`, prompt: q.prompt, kind: q.kind, parts: q.kind === 'figures' ? q.fields.map((f) => f.label) : q.kind === 'choice' ? q.options : [] })),
      results: [
        { label: 'Revised cost per bag', value: 'UGX 115,000' },
        { label: 'Total expenditure', value: 'UGX 345,000' },
        { label: 'Revenue', value: 'UGX 390,000' },
        { label: 'Profit', value: 'UGX 45,000' },
        { label: 'Percentage profit', value: '13.04%' },
        { label: 'Maize profit', value: 'UGX 60,000' },
      ],
      conclusions: 'Switch to maize, which now earns more. Staying with beans is acceptable where the learner gives a reason their figures support.',
      squadBefore: false,
    },
    criteria: activityPage.criteria.map((c, i) => {
      const { levels, ...rest } = CRITERIA[i];
      return { ...rest, name: c.name, marks: String(c.marks), look: c.look, levels: { further: levels[0], developing: levels[1], demonstrating: levels[2] } };
    }),
    misconceptions: ['Ignoring transport expenses', 'Assuming unlimited customer demand', 'Confusing revenue with profit', 'Ignoring the available budget'],
    otherMethods: true,
    partMarks: true,
    settings: { purpose: 'regular', to: 'class', chosen: [], opens: '21/12/2026', due: '28/12/2026', discussion: 'after_hand_in', improve: true },
    followUp: { on: true, task: 'printing', purpose: 'reassessment', category: 'independent', receivers: 'performance', below: '60', rules: ['calculation', 'independent'], retention: true },
  },
  suggestions: {
    prompts: [
      { id: 's1', step: 'understand', text: 'What information is missing?', why: 'The situation does not say whether unsold bags can be returned.' },
      { id: 's2', step: 'plan', text: 'Is there another possible approach?', why: 'Learners may compare by profit or by percentage profit.' },
      { id: 's3', step: 'reflect', text: 'What might affect your conclusion?', why: 'Demand and transport can both change the answer.' },
    ],
    review: [
      { id: 'r1', step: null, text: 'Say whether percentage profit is worked out on cost or on sales.', why: 'Your misconceptions list shows learners often use the wrong amount.' },
      { id: 'r2', step: null, text: 'Read the table aloud, or add a sentence for each row.', why: 'A learner who uses a screen reader meets the figures before the question.' },
    ],
  },
} as const;
