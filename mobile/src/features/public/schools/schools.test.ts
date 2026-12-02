import type { components } from '@/lib/api/schema';

import { MAX_STUDENTS, monthlyCost, schoolsFromApi, studentsFrom, titleParts } from './schools';

type ApiSchools = components['schemas']['SiteSchools'];

const BASE = 'http://localhost:8088';

const api: ApiSchools = {
  eyebrow: 'For schools & institutions',
  title: 'Better Learning.\nHigher Results.\nHappier Teachers.',
  highlight: 'Results.',
  sub: 'Live classes and schemes of work for your school.',
  promises: ['Built on your national curriculum'],
  photo_url: '/api/v1/site/assets/schools/hero.jpg',
  note_url: null,
  features: [
    { icon: 'live', tint: 'blue', title: 'Live Classes', detail: 'Expert teachers for every subject' },
    { icon: 'not-an-icon', tint: 'purple', title: 'Flexible Integration', detail: 'Works alongside your school systems' },
  ],
  calculator: { title: 'Cost Calculator', sub: 'See what Maple costs', students_label: 'Number of students', students: 300, button: 'Calculate cost', note: 'Per learner, a month.' },
  plans: [{ id: 'school-standard', name: 'School Standard', monthly_minor: 3000, currency: 'UGX', blurb: 'Per learner.' }],
  preview: { title: 'Curriculum Template Preview', sub: 'A glimpse.' },
  schemes: [
    {
      track: 'NCDC',
      country: 'Uganda',
      level: 'Primary',
      class: 'P7',
      subject: 'Mathematics',
      topics: [{ position: 1, title: 'Understanding Fractions', objectives: ['Name parts of a whole'] }],
    },
  ],
  setup: { title: 'Start 15-Minute School Setup', sub: 'In 15 minutes.', steps: [{ title: 'Create school account', detail: 'Basic school details' }], cta: 'Start 15-Minute Setup' },
  demo: { label: 'Book a demo', href: 'https://example.com/demo' },
};

describe('schoolsFromApi', () => {
  test('serves pictures from the API and keeps the words', () => {
    const page = schoolsFromApi(api, BASE);
    expect(page.photo).toEqual({ uri: `${BASE}/api/v1/site/assets/schools/hero.jpg` });
    expect(page.note).toBeNull();
    expect(page.calculator).toEqual({ title: 'Cost Calculator', sub: 'See what Maple costs', studentsLabel: 'Number of students', students: 300, button: 'Calculate cost', note: 'Per learner, a month.' });
    expect(page.plans).toEqual([{ id: 'school-standard', name: 'School Standard', monthly: 3000, currency: 'UGX', blurb: 'Per learner.' }]);
    expect(page.schemes[0]).toEqual({
      track: 'NCDC',
      country: 'Uganda',
      level: 'Primary',
      className: 'P7',
      subject: 'Mathematics',
      topics: [{ position: 1, title: 'Understanding Fractions', objectives: ['Name parts of a whole'] }],
    });
  });

  test('falls back to a plain icon and Maple blue for names it does not know', () => {
    const page = schoolsFromApi(api, BASE);
    expect(page.features[0]).toEqual({ icon: 'live', tint: 'blue', title: 'Live Classes', detail: 'Expert teachers for every subject' });
    expect(page.features[1].icon).toBe('grid');
    expect(page.features[1].tint).toBe('blue');
  });

  test('keeps the demo link only when it opens a Maple page', () => {
    expect(schoolsFromApi(api, BASE).demo).toBeNull();
    expect(schoolsFromApi({ ...api, demo: { label: 'Book a demo', href: '/help' } }, BASE).demo).toEqual({ label: 'Book a demo', href: '/help' });
  });
});

describe('the cost calculator', () => {
  test('costs every learner at the plan’s price for a month', () => {
    expect(monthlyCost(300, { monthly: 3000 })).toBe(900_000);
  });

  test('reads the number of students from what was typed', () => {
    expect(studentsFrom('300')).toBe(300);
    expect(studentsFrom(' 1,250 ')).toBe(1250);
    expect(studentsFrom('')).toBeNull();
    expect(studentsFrom('0')).toBeNull();
    expect(studentsFrom('abc')).toBeNull();
    expect(studentsFrom('99999999')).toBe(MAX_STUDENTS);
  });
});

describe('titleParts', () => {
  test('splits each line around its blue words', () => {
    expect(titleParts('Better Learning.\nHigher Results.\nHappier Teachers.', 'Results.')).toEqual([
      { before: 'Better Learning.', accent: '', after: '' },
      { before: 'Higher ', accent: 'Results.', after: '' },
      { before: 'Happier Teachers.', accent: '', after: '' },
    ]);
  });

  test('draws the whole title plainly when the blue words are not in it', () => {
    expect(titleParts('One line', 'Missing')).toEqual([{ before: 'One line', accent: '', after: '' }]);
  });
});
