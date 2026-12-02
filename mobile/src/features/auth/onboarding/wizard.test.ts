import type { components } from '@/lib/api/schema';

import { onboardingWizard } from '@/mock/public';

import { chipPage, choiceOf, flagOf, wizardFromApi, wizardFromSample } from './wizard';

type SetupPage = components['schemas']['SetupPage'];
type Programme = components['schemas']['Programme'];

const subject = (id: number, name: string, compulsory = true) => ({ id, code: name.slice(0, 3).toUpperCase(), name, compulsory });

const uganda: Programme = {
  country: 'UG',
  tracks: [
    {
      id: 1,
      name: 'NCDC',
      rules: [],
      levels: [
        { id: 1, name: 'Nursery', classes: [{ id: 3, name: 'Top Class', grade: 0, subjects: [] }] },
        {
          id: 2,
          name: 'Primary',
          classes: [
            { id: 9, name: 'P6', grade: 6, subjects: [subject(21, 'English'), subject(22, 'Mathematics')] },
            { id: 10, name: 'P7', grade: 7, subjects: [subject(21, 'English'), subject(22, 'Mathematics'), subject(23, 'Integrated Science')] },
          ],
        },
      ],
    },
  ],
};

const page = (extra: Partial<SetupPage> = {}): SetupPage => ({ role: 'student', setup: null, countries: [{ code: 'UG', name: 'Uganda' }], ...extra });

describe('the set-up wizard from the API', () => {
  it("offers the curriculum's classes that have subjects, with the account's role fixed", () => {
    const w = wizardFromApi(page(), [uganda]);
    expect(w.fixedRole).toBe('learner');
    // Curriculum subject names are longer than the design's, so desktop draws three wider chips a row.
    expect(w.chipColumns).toBe(3);
    expect(w.roles.map((r) => r.key)).toEqual(['learner', 'teacher', 'parent', 'admin']);
    expect(w.roles.every((r) => r.photo === undefined)).toBe(true);
    expect(w.countries).toHaveLength(1);
    const ug = w.countries[0];
    expect(ug).toMatchObject({ code: 'UG', name: 'Uganda', flagEmoji: '🇺🇬' });
    expect(ug.curricula.map((c) => [c.id, c.code])).toEqual([[1, 'NCDC']]);
    expect(ug.curricula[0].classes.map((c) => c.name)).toEqual(['P6', 'P7']);
    expect(ug.curricula[0].classes[1].subjects.map((s) => [s.id, s.name, s.icon])).toEqual([
      [21, 'English', 'book'],
      [22, 'Mathematics', 'grid'],
      [23, 'Integrated Science', 'sparkle'],
    ]);
  });

  it('opens on the first class with nothing ticked until the account saves a set-up', () => {
    expect(wizardFromApi(page(), [uganda]).start).toEqual({ country: 0, curriculum: 0, cls: 0, subjects: [] });
  });

  it('opens on the saved set-up', () => {
    const w = wizardFromApi(page({ setup: { country: 'UG', track_id: 1, class_level_id: 10, subject_ids: [22] } }), [uganda]);
    expect(w.start).toEqual({ country: 0, curriculum: 0, cls: 1, subjects: ['Mathematics'] });
  });

  it('leaves out countries with no curriculum and roles it has no card for', () => {
    const w = wizardFromApi(page({ role: 'admin', countries: [{ code: 'KE', name: 'Kenya' }, { code: 'UG', name: 'Uganda' }] }), [uganda]);
    expect(w.countries.map((c) => c.name)).toEqual(['Uganda']);
    expect(w.fixedRole).toBeUndefined();
  });

  it('sends what was picked as ids, keeping only subjects the class offers', () => {
    const w = wizardFromApi(page(), [uganda]);
    expect(choiceOf(w, { country: 0, curriculum: 0, cls: 1, subjects: ['Mathematics', 'Integrated Science', 'News'] })).toEqual({
      country: 'UG',
      track_id: 1,
      class_level_id: 10,
      subject_ids: [22, 23],
    });
  });

  it('draws a flag from a country code', () => {
    expect(flagOf('ke')).toBe('🇰🇪');
    expect(flagOf('')).toBe('');
  });
});

describe('the subject chips', () => {
  const names = (n: number) => Array.from({ length: n }, (_, i) => `Subject ${i + 1}`);

  it('fit on one page up to eight, as the design draws them', () => {
    expect(chipPage(names(8), 0)).toEqual({ shown: names(8), pages: 1 });
  });

  it('page seven at a time behind "Others" when a class offers more', () => {
    const all = names(26);
    expect(chipPage(all, 0)).toEqual({ shown: all.slice(0, 7), pages: 4 });
    expect(chipPage(all, 3).shown).toEqual(all.slice(21));
    expect(chipPage(all, 4).shown).toEqual(all.slice(0, 7));
  });

  it('page five at a time in three columns', () => {
    const all = names(12);
    expect(chipPage(all, 0, 3)).toEqual({ shown: all.slice(0, 5), pages: 3 });
    expect(chipPage(names(6), 0, 3)).toEqual({ shown: names(6), pages: 1 });
  });
});

describe('the sample wizard', () => {
  it("opens on the design's choices with its photos and any role open", () => {
    const w = wizardFromSample(onboardingWizard);
    expect(w.fixedRole).toBeUndefined();
    expect(w.chipColumns).toBeUndefined();
    expect(w.roles[0].photo).toBeDefined();
    expect(w.countries.map((c) => c.name)).toEqual(['Uganda', 'Kenya', 'Nigeria', 'Ghana']);
    const cls = w.countries[0].curricula[0].classes[w.start.cls];
    expect(cls.name).toBe('Primary 7');
    expect(w.start.subjects).toEqual(['Mathematics']);
    expect(cls.subjects.map((s) => s.name)).toContain('Others');
  });
});
