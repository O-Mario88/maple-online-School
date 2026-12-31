/** The form's choices as the Go API sends them, and the sample activity written on them. */
import { mock } from '@/mock';

import type { ApiChoices, ApiClass } from './form-live';
import type { Draft } from './form-page';

export const EAST: ApiClass = {
  id: 49, title: 'Mathematics', stream: 'Senior 1 East', class_level_id: 8, level: 'S1', education_level: 'Lower Secondary', country: 'Uganda',
  institution_id: 5, institution: 'Maple Practice School', subject_id: 3, subject: 'Mathematics', learners: 2, by_constructs: false, exam: 'UCE',
};
export const WEST: ApiClass = { ...EAST, id: 50, stream: 'Senior 1 West' };
export const PHYSICS: ApiClass = { ...EAST, id: 51, title: 'Physics', subject_id: 4, subject: 'Physics' };
/** An Advanced Secondary class, scored on bases of assessment. */
export const ECONOMICS: ApiClass = { ...EAST, id: 53, title: 'Economics', stream: 'Senior 5 Arts', class_level_id: 12, level: 'S5', education_level: 'Advanced Secondary', subject_id: 9, subject: 'Economics', by_constructs: true };
export const MIXED: ApiClass = { ...EAST, id: 52, title: 'Remedial maths', stream: '' };

export const CHOICES: ApiChoices = {
  papers: [{ id: 61, name: 'UCE Mathematics 2025, Paper 1', label: 'maple_practice', minutes: 150, marks: 100, questions: 15, written: 5 }],
  class: EAST,
  topics: [
    {
      id: 11, name: 'Business Arithmetic', term: 3, verified: true, skills: [71],
      subtopics: [{ id: 21, name: 'Profit and Loss' }, { id: 22, name: 'Discounts' }],
      outcomes: [
        { id: 31, text: 'Identify business expenditure', subtopic_id: 21 },
        { id: 32, text: 'Calculate total business costs', subtopic_id: null },
        { id: 33, text: 'Work out a discount', subtopic_id: 22 },
      ],
    },
    { id: 12, name: 'Sets', term: 0, verified: false, skills: [], subtopics: [], outcomes: [{ id: 41, text: 'List a set', subtopic_id: null }] },
  ],
  skills: [
    { id: 71, name: 'Critical thinking and problem-solving' },
    { id: 72, name: 'Mathematical computation' },
    { id: 73, name: 'Cooperation and self-directed learning' },
  ],
  squads: [{ id: 61, name: 'Profit Pals' }],
  learners: [{ id: 76, name: 'Ronald Ochieng', photo: '/media/r.jpg' }, { id: 77, name: 'Amina Nabirye', photo: '' }],
  resources: [{ id: '0b8f', title: 'Business arithmetic notes', kind: 'notes' }, { id: '1c9a', title: 'Profit and loss revision', kind: 'video' }],
  reading_approaches: [],
  follow_up_tasks: [
    { id: 91, title: 'Comparing printing suppliers', minutes: 15, marks: 10, outcomes: [31] },
    { id: 92, title: 'Sorting sets', minutes: null, marks: null, outcomes: [41] },
  ],
};

const sample = mock.teacher.activityForm.draft as Draft;
const ID: Readonly<Record<string, string>> = { o1: '31', o2: '32', o3: '32', o4: '31' };

/** "Starting a School Business", with the sample's keys replaced by the API's ids. */
export const DRAFT: Draft = {
  ...sample,
  classId: '5:Senior 1 East',
  subject: '3',
  topic: '11',
  subtopic: '21',
  outcomes: ['31', '32'],
  skills: ['71', '72'],
  tasks: sample.tasks.map((t) => ({ ...t, outcome: ID[t.outcome], resource: t.resource ? '0b8f' : '' })),
  criteria: sample.criteria.map((c) => ({ ...c, outcome: ID[c.outcome] ?? '' })),
  followUp: { ...sample.followUp, task: '91' },
};
