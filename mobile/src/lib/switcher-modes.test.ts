import { modesFrom, startingMode } from './switcher-modes';

const designed = [
  { key: 'learner', portal: 'learner' as const, title: 'Learner Mode', tagline: 'Student • Sample Learner', detail: 'Your lessons and progress.', short: 'Lessons.', icon: 'cap' as const, tint: '#1463F3', tile: 11, photo: 21 },
  { key: 'tutor', portal: 'teacher' as const, title: 'Tutor Mode', tagline: 'Independent tutor • Sample Teacher', detail: 'Teach your own classes.', short: 'Teach.', icon: 'school' as const, tint: '#7C3AED', tile: 12, photo: 22 },
  { key: 'school-teacher', portal: 'teacher' as const, title: 'School Teacher Mode', tagline: 'Sample School', detail: 'Teach at school.', short: 'School.', icon: 'school' as const, tint: '#16A34A', tile: 13, photo: 23 },
];

describe('the role switcher cards', () => {
  test("each of the person's own modes gets the design's tile, colour and description", () => {
    const [learner] = modesFrom(['learner'], designed);
    expect(learner).toMatchObject({ key: 'learner', portal: 'learner', title: 'Learner Mode', detail: 'Your lessons and progress.', short: 'Lessons.', tint: '#1463F3', tile: 11 });
  });

  test("the design's sample person is left out: no name, no photo", () => {
    const [learner] = modesFrom(['learner'], designed);
    expect(learner.tagline).toBe('');
    expect(learner.photo).toBeUndefined();
  });

  test('a mode the design has no card for gets the plain icon card', () => {
    const [parent] = modesFrom(['parent'], designed);
    expect(parent).toMatchObject({ key: 'parent', title: 'Parent Mode', tile: undefined, icon: 'people' });
  });

  test('without design data every mode is the plain icon card', () => {
    expect(modesFrom(['learner', 'teacher'], undefined).map((m) => m.tile)).toEqual([undefined, undefined]);
  });
});

describe("a teacher's workspaces in the switcher", () => {
  const schools = { schools: [{ id: 1, name: 'Lakeview International School', roles: ['subject_teacher'], capabilities: [] }, { id: 2, name: 'Kampala Hill School', roles: ['subject_teacher'], capabilities: [] }], personal: true };

  test("each school is a School Teacher card named after it, then the Independent Tutor card", () => {
    const modes = modesFrom(['learner', 'teacher'], designed, schools);
    expect(modes.map((m) => [m.key, m.title, m.tagline, m.workspace])).toEqual([
      ['learner', 'Learner Mode', '', undefined],
      ['school-teacher:1', 'School Teacher Mode', 'Lakeview International School', '1'],
      ['school-teacher:2', 'School Teacher Mode', 'Kampala Hill School', '2'],
      ['tutor', 'Independent Tutor Mode', '', 'personal'],
    ]);
  });

  test("the cards take the design's School Teacher and Tutor tiles", () => {
    const modes = modesFrom(['teacher'], designed, schools);
    expect(modes.map((m) => m.tile)).toEqual([13, 13, 12]);
  });

  test('a teacher with no school has only the Independent Tutor card', () => {
    expect(modesFrom(['teacher'], designed, { schools: [], personal: true }).map((m) => m.title)).toEqual(['Independent Tutor Mode']);
  });

  test('a school teacher with no personal teaching has only their schools', () => {
    expect(modesFrom(['teacher'], designed, { schools: schools.schools.slice(0, 1), personal: false }).map((m) => m.key)).toEqual(['school-teacher:1']);
  });

  test('until the workspaces are known the teacher keeps the one Teacher card', () => {
    expect(modesFrom(['teacher'], designed).map((m) => m.title)).toEqual(['Teacher Mode']);
  });
});

describe('the mode a portal starts in', () => {
  test("a teacher starts in their school's mode before their own tutoring, as the real app opens their first school", () => {
    expect(startingMode(designed, 'teacher')?.key).toBe('school-teacher');
    expect(startingMode(designed.filter((m) => m.key !== 'school-teacher'), 'teacher')?.key).toBe('tutor');
    expect(startingMode(designed, 'learner')?.key).toBe('learner');
  });
});

describe("a learner's two kinds of work in the switcher (audit A77)", () => {
  const school = { id: 32, name: 'Acceptance High School', level: 'S1' };

  test('a learner with a school and subjects of their own chooses between them', () => {
    const modes = modesFrom(['learner'], designed, undefined, { independent: true, own_study: true, schools: [school] });
    expect(modes.map((m) => [m.key, m.title, m.tagline, m.learning])).toEqual([
      ['learner:school', 'School work', 'Acceptance High School · S1', 'school'],
      ['learner:personal', 'My own study', 'The subjects you chose and your own practice', 'personal'],
    ]);
    expect(startingMode(modes, 'learner')?.key).toBe('learner:school');
  });

  test('a school whose class is not known yet is only named, and two schools are both named', () => {
    const [work] = modesFrom(['learner'], designed, undefined, { independent: true, own_study: true, schools: [school, { id: 33, name: 'Hill School', level: '' }] });
    expect(work.tagline).toBe('Acceptance High School · S1, Hill School');
  });

  test('a learner with only one of the two keeps the one card', () => {
    for (const learning of [{ independent: true, own_study: true, schools: [] }, { independent: true, own_study: false, schools: [school] }])
      expect(modesFrom(['learner'], designed, undefined, learning).map((m) => m.title)).toEqual(['Learner Mode']);
  });
});
