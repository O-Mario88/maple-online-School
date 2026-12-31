import type { components } from '@/lib/api/schema';

import { onboardingWizard } from '@/mock/public';

import { chipPage, choiceOf, electiveNote, electiveRefusal, flagOf, subjectsOnMove, toggleSubject, withTimeZone, wizardFromApi, wizardFromSample } from './wizard';

type SetupPage = components['schemas']['SetupPage'];
type Programme = components['schemas']['Programme'];

const subject = (id: number, name: string, compulsory = true) => ({ id, code: name.slice(0, 3).toUpperCase(), name, compulsory });

const uganda: Programme = {
  country: 'UG',
  tracks: [
    {
      id: 1,
      name: 'Uganda CBC',
      rules: [],
      sources: [],
      levels: [
        { id: 1, name: 'Nursery', curriculum: null, sources: [], assessment: null, classes: [{ id: 3, name: 'Top Class', grade: 0, subjects: [] }] },
        {
          id: 2,
          name: 'Primary',
          curriculum: null, sources: [], assessment: null,
          classes: [
            { id: 9, name: 'P6', grade: 6, subjects: [subject(21, 'English'), subject(22, 'Mathematics')] },
            { id: 10, name: 'P7', grade: 7, subjects: [subject(21, 'English'), subject(22, 'Mathematics'), subject(23, 'Integrated Science')] },
          ],
        },
      ],
    },
  ],
};

const page = (extra: Partial<SetupPage> = {}): SetupPage => ({
  role: 'student',
  setup: null,
  countries: [{ code: 'UG', name: 'Uganda' }],
  home_countries: [{ code: 'UG', name: 'Uganda' }, { code: 'KE', name: 'Kenya' }],
  school_offerings: [],
  school_class: null,
  arranged_alternatives: [],
  ...extra,
});

describe('the set-up wizard from the API', () => {
  it("offers the curriculum's classes that have subjects, with the account's role fixed", () => {
    const w = wizardFromApi(page(), [uganda]);
    expect(w.fixedRole).toBe('learner');
    // Curriculum subject names are longer than the design's, so desktop draws three wider chips a row.
    expect(w.chipColumns).toBe(3);
    expect(w.roles.map((r) => r.key)).toEqual(['learner', 'teacher', 'parent', 'admin']);
    expect(w.roles.every((r) => r.photo === undefined)).toBe(true);
    expect(w.countries).toEqual([
      { code: 'UG', name: 'Uganda', flagEmoji: '🇺🇬' },
      { code: 'KE', name: 'Kenya', flagEmoji: '🇰🇪' },
    ]);
    expect(w.curricula.map((c) => [c.id, c.code, c.country])).toEqual([[1, 'Uganda CBC', 'UG']]);
    expect(w.curricula[0].classes.map((c) => c.name)).toEqual(['P6', 'P7']);
    expect(w.curricula[0].classes[1].subjects.map((s) => [s.id, s.name, s.icon])).toEqual([
      [21, 'English', 'book'],
      [22, 'Mathematics', 'grid'],
      [23, 'Integrated Science', 'sparkle'],
    ]);
  });

  it('opens on the first class with nothing ticked until the account saves a set-up', () => {
    expect(wizardFromApi(page(), [uganda]).start).toEqual({ country: 0, curriculum: 0, cls: 0, subjects: [] });
  });

  it("opens on the class a learner's school put them in, or on the school's curriculum while they are in none", () => {
    const kenya: Programme = { ...uganda, country: 'KE', tracks: uganda.tracks.map((t) => ({ ...t, id: 2, name: 'Kenya CBE' })) };
    const both = { countries: [{ code: 'KE', name: 'Kenya' }, { code: 'UG', name: 'Uganda' }], home_countries: [{ code: 'KE', name: 'Kenya' }, { code: 'UG', name: 'Uganda' }] };
    const at = (class_level_id: number | null) => wizardFromApi(page({ ...both, school_class: { school: 'Acceptance High School', track_id: 1, class_level_id, class_name: '' } }), [kenya, uganda]).start;
    expect(at(10)).toEqual({ country: 1, curriculum: 1, cls: 1, subjects: [] });
    expect(at(null)).toEqual({ country: 1, curriculum: 1, cls: 0, subjects: [] });
    expect(wizardFromApi(page(both), [kenya, uganda]).start).toEqual({ country: 0, curriculum: 0, cls: 0, subjects: [] });
  });

  it('opens on the saved set-up', () => {
    const w = wizardFromApi(page({ setup: { home_country: 'KE', country: 'UG', track_id: 1, class_level_id: 10, subject_ids: [22] } }), [uganda]);
    expect(w.start).toEqual({ country: 1, curriculum: 0, cls: 1, subjects: ['Mathematics'] });
  });

  it('offers every curriculum wherever the learner lives, and no card for a role it has none for', () => {
    const w = wizardFromApi(page({ role: 'admin', countries: [{ code: 'KE', name: 'Kenya' }, { code: 'UG', name: 'Uganda' }] }), [uganda]);
    expect(w.countries.map((c) => c.name)).toEqual(['Uganda', 'Kenya']);
    expect(w.curricula.map((c) => c.code)).toEqual(['Uganda CBC']);
    expect(w.fixedRole).toBeUndefined();
  });

  it('sends what was picked as ids, keeping only subjects the class offers', () => {
    const w = wizardFromApi(page(), [uganda]);
    expect(choiceOf(w, { country: 1, curriculum: 0, cls: 1, subjects: ['Mathematics', 'Integrated Science', 'News'] })).toEqual({
      home_country: 'KE',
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

describe("a learner's subjects where the class has CBC rules", () => {
  const lowerSecondary: Programme = {
    country: 'UG',
    tracks: [
      {
        id: 1,
        name: 'NCDC',
        rules: [
          { key: 'electives-s1-s2', kind: 'elective_limit', classes: ['S1'], min_electives: 1, max_electives: 1 },
          { key: 'electives-s3-s4', kind: 'elective_limit', classes: ['S3'], min_electives: 1, max_electives: 2 },
          { key: 'alt-general-science', kind: 'alternative', classes: ['S1', 'S3'], subject: 'GEN', replaces: ['BIO'], requires: 'approved_accommodation' },
        ],
        sources: [],
        levels: [
          {
            id: 3,
            name: 'Lower Secondary',
            curriculum: null, sources: [], assessment: null,
            classes: [
              { id: 11, name: 'S1', grade: 8, subjects: [subject(31, 'English'), subject(32, 'Biology'), subject(33, 'General Science', false), subject(34, 'French', false), subject(35, 'ICT', false)] },
              { id: 13, name: 'S3', grade: 10, subjects: [subject(31, 'English'), subject(34, 'French', false), subject(35, 'ICT', false), subject(36, 'Art', false)] },
            ],
          },
        ],
      },
    ],
  };
  const learner = () => wizardFromApi(page({ setup: { country: 'UG', track_id: 1, class_level_id: 11, subject_ids: [34] } }), [lowerSecondary]);
  const s1 = () => learner().curricula[0].classes[0];
  const s3 = () => learner().curricula[0].classes[1];

  it('locks the compulsory subjects in, leaves electives to choose and hides what only a school arranges', () => {
    expect(s1().compulsory?.map((s) => s.name)).toEqual(['English', 'Biology']);
    expect(s1().subjects.map((s) => s.name)).toEqual(['French', 'ICT']);
    expect(s1().electives).toEqual({ min: 1, max: 1 });
    expect(learner().start.subjects).toEqual(['English', 'Biology', 'French']);
  });

  it('lets a teacher pick any offered subject', () => {
    const cls = wizardFromApi(page({ role: 'teacher' }), [lowerSecondary]).curricula[0].classes[0];
    expect(cls.compulsory).toBeUndefined();
    expect(cls.electives).toBeUndefined();
    expect(cls.subjects.map((s) => s.name)).toContain('General Science');
  });

  it('keeps compulsory subjects ticked, swaps the one elective and stops at the most electives', () => {
    expect(toggleSubject(s1(), ['English', 'Biology', 'French'], 'English')).toEqual(['English', 'Biology', 'French']);
    expect(toggleSubject(s1(), ['English', 'Biology', 'French'], 'ICT')).toEqual(['English', 'Biology', 'ICT']);
    expect(toggleSubject(s1(), ['English', 'Biology', 'French'], 'French')).toEqual(['English', 'Biology']);
    expect(toggleSubject(s3(), ['English', 'French', 'ICT'], 'Art')).toEqual(['English', 'French', 'ICT']);
    expect(toggleSubject(s3(), ['English', 'French'], 'Art')).toEqual(['English', 'French', 'Art']);
  });

  it('says why one more elective changes nothing once the most are chosen', () => {
    expect(electiveRefusal(s3(), ['English', 'French', 'ICT'], 'Art')).toBe('You can choose at most 2 electives. Untick one first.');
    expect(electiveRefusal(s3(), ['English', 'French'], 'Art')).toBeNull();
    expect(electiveRefusal(s3(), ['English', 'French', 'ICT'], 'ICT')).toBeNull();
    expect(electiveRefusal(s1(), ['English', 'Biology', 'French'], 'ICT')).toBeNull();
    expect(electiveRefusal(s1(), ['English', 'Biology', 'French'], 'English')).toBeNull();
  });

  it('says what is included and how many electives to choose', () => {
    expect(electiveNote(s1(), ['English', 'Biology'])).toEqual({ text: '2 compulsory subjects are included. Choose exactly one elective.', ready: false });
    expect(electiveNote(s3(), ['English', 'French'])).toEqual({ text: '1 compulsory subject is included. Choose one or two electives.', ready: true });
    expect(electiveNote(wizardFromApi(page(), [uganda]).curricula[0].classes[0], [])).toBeNull();
  });

  it("ticks the new class's compulsory subjects when the class changes", () => {
    expect(subjectsOnMove(s3(), ['English', 'Biology', 'French'])).toEqual(['English', 'French']);
    expect(subjectsOnMove(s1(), ['French', 'Art'])).toEqual(['English', 'Biology', 'French']);
  });

  it("offers only the electives the learner's school teaches in a class it has set up", () => {
    const atSchool = wizardFromApi(page({ school_offerings: [{ class_level_id: 11, subject_ids: [35] }] }), [lowerSecondary]).curricula[0].classes;
    expect(atSchool[0].subjects.map((s) => s.name)).toEqual(['ICT']);
    expect(atSchool[0].compulsory?.map((s) => s.name)).toEqual(['English', 'Biology']);
    expect(atSchool[1].subjects.map((s) => s.name)).toEqual(['French', 'ICT', 'Art']);
    const teacher = wizardFromApi(page({ role: 'teacher', school_offerings: [{ class_level_id: 11, subject_ids: [35] }] }), [lowerSecondary]);
    expect(teacher.curricula[0].classes[0].subjects.map((s) => s.name)).toContain('French');
  });

  it('includes an alternative the school arranged for the learner in place of what it replaces', () => {
    const arranged = (role = 'student') => wizardFromApi(page({ role, arranged_alternatives: ['GEN'] }), [lowerSecondary]).curricula[0].classes;
    const [s1Arranged, s3Arranged] = arranged();
    expect(s1Arranged.compulsory?.map((s) => s.name)).toEqual(['English', 'General Science']);
    expect(s1Arranged.subjects.map((s) => s.name)).toEqual(['French', 'ICT']);
    expect(electiveNote(s1Arranged, ['English', 'General Science'])).toEqual({
      text: '2 compulsory subjects are included, with General Science in place of Biology, as your school arranged. Choose exactly one elective.',
      ready: false,
    });
    // S3 has no General Science, so nothing there changes.
    expect(s3Arranged.compulsory?.map((s) => s.name)).toEqual(['English']);
    expect(electiveNote(s3Arranged, ['English'])?.text).toBe('1 compulsory subject is included. Choose one or two electives.');
    const w = wizardFromApi(page({ arranged_alternatives: ['GEN'] }), [lowerSecondary]);
    expect(choiceOf(w, { country: 0, curriculum: 0, cls: 0, subjects: ['English', 'General Science', 'French'] })?.subject_ids).toEqual([31, 33, 34]);
    expect(arranged('teacher')[0].compulsory).toBeUndefined();
  });

  it('sends the compulsory subjects with the electives', () => {
    expect(choiceOf(learner(), { country: 0, curriculum: 0, cls: 0, subjects: ['English', 'Biology', 'ICT'] })?.subject_ids).toEqual([31, 32, 35]);
  });
});

describe("a Kenyan Senior School learner's subjects", () => {
  const kenya: Programme = {
    country: 'KE',
    tracks: [
      {
        id: 2,
        name: 'Kenya CBE',
        rules: [
          { key: 'ke-senior-electives', kind: 'elective_limit', classes: ['Grade 10'], min_electives: 3, max_electives: 3 },
          { key: 'ke-senior-mathematics', kind: 'alternative', classes: ['Grade 10'], subject: 'COR', replaces: ['ESS'] },
        ],
        sources: [],
        levels: [
          {
            id: 4,
            name: 'Senior School',
            curriculum: null, sources: [], assessment: null,
            classes: [
              {
                id: 20,
                name: 'Grade 10',
                grade: 10,
                subjects: [subject(41, 'English'), subject(42, 'Essential Mathematics'), subject(43, 'Core Mathematics', false), subject(44, 'Biology', false), subject(45, 'Chemistry', false), subject(46, 'Physics', false), subject(47, 'Geography', false)],
              },
            ],
          },
        ],
      },
    ],
  };
  const g10 = () => wizardFromApi(page({ countries: [{ code: 'KE', name: 'Kenya' }] }), [kenya]).curricula[0].classes[0];

  it('offers Core Mathematics as a choice in place of Essential Mathematics, not as an elective', () => {
    expect(g10().subjects.map((s) => s.name)).toEqual(['Core Mathematics', 'Biology', 'Chemistry', 'Physics', 'Geography']);
    const core = toggleSubject(g10(), ['English', 'Essential Mathematics'], 'Core Mathematics');
    expect(core).toEqual(['English', 'Core Mathematics']);
    expect(toggleSubject(g10(), core, 'Core Mathematics')).toEqual(['English', 'Essential Mathematics']);
    const three = ['English', 'Core Mathematics', 'Biology', 'Chemistry', 'Physics'];
    expect(toggleSubject(g10(), three, 'Geography')).toEqual(three);
    expect(electiveNote(g10(), three)).toEqual({ text: '2 compulsory subjects are included, with Core Mathematics in place of Essential Mathematics. Choose exactly three electives.', ready: true });
    expect(electiveNote(g10(), ['English', 'Essential Mathematics', 'Biology'])?.ready).toBe(false);
  });

  it('keeps Core Mathematics in place of Essential Mathematics on reopening, and sends it', () => {
    expect(subjectsOnMove(g10(), ['Core Mathematics', 'Biology'])).toEqual(['English', 'Core Mathematics', 'Biology']);
    // Electives carried from another class stop at the new class's most.
    expect(subjectsOnMove(g10(), ['Biology', 'Chemistry', 'Physics', 'Geography'])).toEqual(['English', 'Essential Mathematics', 'Biology', 'Chemistry', 'Physics']);
    const w = wizardFromApi(page({ countries: [{ code: 'KE', name: 'Kenya' }] }), [kenya]);
    expect(choiceOf(w, { country: 0, curriculum: 0, cls: 0, subjects: ['English', 'Core Mathematics', 'Biology', 'Chemistry', 'Physics'] })?.subject_ids).toEqual([41, 43, 44, 45, 46]);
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
    // Every board once, wherever the learner lives.
    expect(w.curricula.map((c) => c.code)).toEqual(['UNEB', 'Cambridge', 'KNEC', 'WAEC']);
    const cls = w.curricula[0].classes[w.start.cls];
    expect(cls.name).toBe('Primary 7');
    expect(w.start.subjects).toEqual(['Mathematics']);
    expect(cls.subjects.map((s) => s.name)).toContain('Others');
  });
});

describe('the time zone', () => {
  const choice = { home_country: 'CA', country: 'UG', track_id: 1, class_level_id: 10, subject_ids: [] };

  it("goes with the set-up as the device's own zone, apart from the curriculum", () => {
    expect(withTimeZone(choice, 'America/Toronto')).toEqual({ ...choice, time_zone: 'America/Toronto' });
  });

  it('is left out when the device does not name one, so the saved zone stays', () => {
    expect(withTimeZone(choice, undefined)).toEqual(choice);
    expect(withTimeZone(choice, 'UTC')).toEqual(choice);
  });
});
