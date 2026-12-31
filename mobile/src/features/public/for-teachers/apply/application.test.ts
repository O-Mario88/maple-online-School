import type { components } from '@/lib/api/schema';

import {
  addRow,
  type Answers,
  applicationFromApi,
  canEdit,
  CURRICULA,
  EMPTY_ANSWERS,
  matchingSubjects,
  removeRow,
  setRow,
  stepDone,
  toggle,
  tutorSubjects,
} from './application';

type ApiApplication = components['schemas']['TeacherApplication'];

const complete: Answers = {
  ...EMPTY_ANSWERS,
  dial_code: '+256',
  phone: '772345678',
  country: 'UG',
  city: 'Kampala',
  birth_date: '1990-04-12',
  gender: 'male',
  bio: 'Passionate mathematics teacher.',
  subjects: ['Mathematics'],
  curricula: ['uneb'],
  levels: ['lower_secondary'],
  modes: ['live'],
  languages: ['english'],
  experience: '6_10',
  occupation: 'classroom_teacher',
  education: [{ level: 'bachelors', title: 'B.Ed.', institution: 'Makerere University', year: 2018 }],
  work: [{ institution: 'Greenhill High School', role: 'Mathematics Teacher', from: 2018, to: 0 }],
};

const api: ApiApplication = {
  user: 7,
  full_name: 'Patrick Okello',
  email: 'patrick@example.com',
  status: 'draft',
  answers: { city: 'Gulu' },
  documents: [{ id: 'd1', kind: 'government_id', file_name: 'id.pdf', content_type: 'application/pdf', size: 2048, uploaded_at: '2026-12-05T10:00:00Z', url: '/api/v1/teacher-application/documents/d1/file/?exp=1&sig=a' }],
  photo_url: '/api/v1/media/p1/?exp=1&sig=b',
  missing: ['your phone number'],
  submitted_at: null,
  decided_at: null,
  decline_reason: '',
};

describe('applicationFromApi', () => {
  it('fills every unanswered answer, and opens documents and the photo from the API', () => {
    const app = applicationFromApi(api, 'https://api.maple.test');
    expect(app.answers).toEqual({ ...EMPTY_ANSWERS, city: 'Gulu' });
    expect(app.documents[0].url).toBe('https://api.maple.test/api/v1/teacher-application/documents/d1/file/?exp=1&sig=a');
    expect(app.photo).toEqual({ uri: 'https://api.maple.test/api/v1/media/p1/?exp=1&sig=b' });
    expect(app.missing).toEqual(['your phone number']);
  });

  it('has no photo when the account has none', () => {
    expect(applicationFromApi({ ...api, photo_url: null }, '').photo).toBeNull();
  });
});

describe('stepDone', () => {
  const docs = [{ kind: 'government_id' }, { kind: 'academic' }] as const;

  it('ticks each step once its required answers and documents are in', () => {
    expect(stepDone('personal', complete, docs, true)).toBe(true);
    expect(stepDone('profile', complete, docs, true)).toBe(true);
    expect(stepDone('qualifications', complete, docs, true)).toBe(true);
    expect(stepDone('verification', complete, docs, true)).toBe(true);
    expect(stepDone('review', complete, docs, true)).toBe(false);
  });

  it('leaves a step unticked while something it asks for is missing', () => {
    expect(stepDone('personal', { ...complete, gender: '' }, docs, true)).toBe(false);
    expect(stepDone('profile', complete, docs, false)).toBe(false);
    expect(stepDone('profile', { ...complete, languages: ['other'] }, docs, true)).toBe(false);
    expect(stepDone('qualifications', { ...complete, education: [{ ...complete.education[0], year: 0 }] }, docs, true)).toBe(false);
    expect(stepDone('qualifications', complete, [{ kind: 'government_id' }], true)).toBe(false);
    expect(stepDone('verification', complete, [{ kind: 'academic' }], true)).toBe(false);
  });
});

describe('editing answers', () => {
  it('toggles a choice without changing the list it was given', () => {
    const before = ['uneb'];
    expect(toggle(before, 'kcse')).toEqual(['uneb', 'kcse']);
    expect(toggle(before, 'uneb')).toEqual([]);
    expect(before).toEqual(['uneb']);
  });

  it('adds, changes and removes rows without changing the rows it was given', () => {
    const rows = complete.education;
    const added = addRow(rows, { level: '', title: '', institution: '', year: 0 });
    expect(added).toHaveLength(2);
    expect(setRow(added, 1, { title: 'M.Ed.' })[1].title).toBe('M.Ed.');
    expect(removeRow(added, 0)).toEqual([added[1]]);
    expect(rows).toHaveLength(1);
  });

  it('finds subjects by any part of their name, leaving out those already chosen', () => {
    const all = ['Mathematics', 'Physics', 'Biology', 'Additional Mathematics'];
    expect(matchingSubjects(all, 'math', ['Mathematics'])).toEqual(['Additional Mathematics']);
    expect(matchingSubjects(all, '', [])).toEqual(all);
    expect(matchingSubjects(['Biology', 'Mathematics'], 'core math', [])).toEqual(['Mathematics']);
  });

  it('offers one Mathematics, not one for each examination, and keeps a subject named by level alone', () => {
    expect(tutorSubjects(['Core Mathematics', 'Biology', 'Mathematics', 'Principal Mathematics', 'Subsidiary ICT'])).toEqual(['Biology', 'Mathematics', 'Subsidiary ICT']);
  });
});

it('lets the teacher change only a draft or a declined application', () => {
  expect(canEdit('draft')).toBe(true);
  expect(canEdit('declined')).toBe(true);
  expect(canEdit('submitted')).toBe(false);
  expect(canEdit('approved')).toBe(false);
});

it('offers the curricula in the reference, labelled', () => {
  expect(CURRICULA.map((c) => c.label)).toEqual(['UNEB', 'KCSE', 'WAEC', 'IGCSE', 'IB', 'Common Core']);
});
