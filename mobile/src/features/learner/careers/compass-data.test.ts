import type { components } from '@/lib/api/schema';

import { compassFromApi, levelOf, mineOf } from './compass-data';

type Api = components['schemas']['CareerCompass'];

const BASE = 'http://api.test';

const api = (over: Partial<Api['compass']> = {}, mine: Partial<Api['mine']> = {}): Api => ({
  compass: {
    photos: {
      hero: '/api/v1/site/assets/careers/hero.png',
      hero_phone: null,
      assessment: null,
      interests_hero: null,
      directory_hero: null,
      journey: {},
      heroes: { events: '/api/v1/site/assets/careers/ev.png' },
      art: {},
      interests: { science: '/api/v1/site/assets/careers/i-science.png' },
    },
    tiles: [{ key: 'science', label: 'Science', photo: '/api/v1/site/assets/careers/t.png' }],
    areas: [
      { id: 'health', label: 'Health & Life Sciences', icon: 'pulse' },
      { id: 'space', label: 'Space', icon: 'rocket-ship' },
    ],
    options: { interests: ['science'], strengths: ['Biology'], environments: ['hospital'] },
    careers: [
      {
        id: 'nurse',
        title: 'Nurse',
        field: 'Health',
        area: 'health',
        photo: '/api/v1/site/assets/careers/nurse.png',
        icon: 'pulse',
        overview: 'Nurses care for patients.',
        responsibilities: [],
        interests: ['science'],
        strengths: ['Biology'],
        environments: ['hospital'],
        essentials: ['Biology'],
        o_level: 'Do well in Biology.',
        pathways: [
          { level: 'Diploma', title: 'Diploma in Nursing', years: '3 years' },
          { level: 'Apprenticeship', title: 'Not a route the design draws', years: '1 year' },
        ],
        progression: [],
        related: [],
        market: { note: 'Needed.', source: 'Sample', date: 'Nov 2026' },
        advice: { by: 'A nurse', text: 'Volunteer.' },
      },
      { id: 'astronaut', title: 'Astronaut', field: 'Space', area: 'space', photo: null, icon: 'pulse', overview: '', responsibilities: [], interests: [], strengths: [], environments: [], essentials: [], o_level: '', pathways: [], progression: [], related: [], market: { note: '', source: '', date: '' }, advice: { by: '', text: '' } },
    ],
    scholarships: [
      { id: 'health-futures', title: 'Health Futures', provider: 'KLU', amount: 'Full tuition', type: 'Full tuition', eligibility: 'UACE.', deadline: '2027-01-31', level: 'Undergraduate', area: 'health', icon: 'cap', tint: '#EAF0F8', color: '#2D4A6E' },
      { id: 'odd', title: 'Odd', provider: 'X', amount: '', type: 'Loan', eligibility: '', deadline: '2027-01-31', level: 'Undergraduate', area: 'health', icon: 'cap', tint: '', color: '' },
    ],
    events: [
      { id: 'e1', title: 'Open Day', host: 'KLU', host_kind: 'institution', when: 'Sat', date: '2026-12-05', time: '10:00 AM', place: 'Online', format: 'Virtual', kind: 'Open Day', area: 'health', levels: ['S.5'], about: 'Health.', photo: '/api/v1/site/assets/careers/e1.png', sponsored: true },
      { id: 'e2', title: 'Guidance', host: 'Maple', host_kind: 'maple', when: 'Wed', date: '2026-11-18', time: '4:00 PM', place: 'Online', format: 'Virtual', kind: 'Group Guidance', area: null, levels: ['S.3'], about: '', photo: null, sponsored: false },
    ],
    universities: [],
    programs: [],
    ...over,
  },
  mine: {
    answers: { interests: ['science'], strengths: ['Biology'], environments: ['hospital'] },
    preferences: { helping: 2 },
    saved_careers: ['nurse'],
    saved_scholarships: ['health-futures'],
    scholarship_plans: [],
    viewed: ['nurse'],
    actions: [{ id: 'a1', text: 'Visit a clinic', due: '2026-12-20', done: false }],
    registrations: { e1: 'registered' },
    ...mine,
  },
});

const learner = { name: 'Daniel', className: 'S5', subjects: ['Biology', 'Chemistry'] };

describe('Career Compass from the API', () => {
  test('pictures are served from the API', () => {
    const cc = compassFromApi(api(), BASE, learner);
    expect(cc.photos.hero).toEqual({ uri: 'http://api.test/api/v1/site/assets/careers/hero.png' });
    expect(cc.photos.heroPhone).toBeUndefined();
    expect(cc.photos.heroes.events).toEqual({ uri: 'http://api.test/api/v1/site/assets/careers/ev.png' });
    expect(cc.photos.interests.science).toEqual({ uri: 'http://api.test/api/v1/site/assets/careers/i-science.png' });
    // The career pictures double as the "explore by interest" photos.
    expect(cc.photos.careers.nurse).toEqual({ uri: 'http://api.test/api/v1/site/assets/careers/nurse.png' });
    expect(cc.tiles[0].photo).toEqual({ uri: 'http://api.test/api/v1/site/assets/careers/t.png' });
  });

  test('only what the design can draw is kept', () => {
    const cc = compassFromApi(api(), BASE, learner);
    expect(cc.areas.map((a) => a.id)).toEqual(['health']);
    expect(cc.careers.map((c) => c.id)).toEqual(['nurse']);
    expect(cc.careers[0].pathways.map((p) => p.level)).toEqual(['Diploma']);
    expect(cc.careers[0].oLevel).toBe('Do well in Biology.');
    expect(cc.scholarships.map((s) => s.id)).toEqual(['health-futures']);
  });

  test('events keep their host and say when they are sponsored', () => {
    const [open, guidance] = compassFromApi(api(), BASE, learner).events;
    expect(open).toMatchObject({ hostKind: 'institution', sponsored: true, area: 'health', photo: { uri: 'http://api.test/api/v1/site/assets/careers/e1.png' } });
    expect(guidance).toMatchObject({ hostKind: 'maple', sponsored: false, area: null });
  });

  test('the learner is who is signed in, at their class and with their subjects', () => {
    const cc = compassFromApi(api(), BASE, learner);
    expect(cc.learner).toEqual({ name: 'Daniel', level: 'S.5', subjects: ['Biology', 'Chemistry'] });
  });

  test("the learner's own Career Compass comes back as the design keeps it", () => {
    const cc = compassFromApi(api(), BASE, learner);
    expect(cc.saved).toEqual({ careers: ['nurse'], programs: [], scholarships: ['health-futures'], scholarshipPlans: [], communities: [] });
    expect(cc.registrations).toEqual({ e1: 'registered' });
    expect(cc.actions).toEqual([{ id: 'a1', text: 'Visit a clinic', due: '2026-12-20', done: false }]);
    expect(cc.preferences).toEqual({ helping: 2 });
    expect(cc.viewed).toEqual(['nurse']);
  });

  test('what Maple has no service for yet is empty', () => {
    const cc = compassFromApi(api(), BASE, learner);
    expect(cc.universities).toEqual([]);
    expect(cc.programs).toEqual([]);
    expect(cc.communities).toEqual([]);
    expect(cc.counseling.counselors).toEqual([]);
    expect(cc.counseling.credits).toBe(0);
  });
});

describe('levelOf', () => {
  test('a secondary class reads as the design writes it', () => {
    expect(levelOf('S5')).toBe('S.5');
    expect(levelOf('S1')).toBe('S.1');
  });
  test('other classes keep their names, and no class is no level', () => {
    expect(levelOf('P7')).toBe('P7');
    expect(levelOf(null)).toBe('');
  });
});

describe('mineOf', () => {
  test("what the learner keeps goes back to the API in the API's words", () => {
    const mine = mineOf({
      answers: { interests: ['science'], strengths: [], environments: ['lab'] },
      preferences: { 'real-world': 3 },
      viewed: ['nurse'],
      saves: { careers: ['nurse'], scholarships: ['health-futures'], scholarshipPlans: ['health-futures'], actions: [{ id: 'a1', text: 'Go', due: '2026-12-01', done: true }], events: { e2: 'interested' } },
    });
    expect(mine).toEqual({
      answers: { interests: ['science'], strengths: [], environments: ['lab'] },
      preferences: { 'real-world': 3 },
      saved_careers: ['nurse'],
      saved_scholarships: ['health-futures'],
      scholarship_plans: ['health-futures'],
      viewed: ['nurse'],
      actions: [{ id: 'a1', text: 'Go', due: '2026-12-01', done: true }],
      registrations: { e2: 'interested' },
    });
  });
});
