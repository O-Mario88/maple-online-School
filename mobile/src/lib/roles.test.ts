import { accommodationSchools, admissionsSchools, coCurricularSchools, libraryReviewSchools, librarySchools, homeFor, isLeader, isStaff, leaderSchools, schemeSchools } from './roles';

describe('isLeader', () => {
  it('is true only for active school leadership roles', () => {
    expect(isLeader([{ role: 'headteacher', status: 'active' }])).toBe(true);
    expect(isLeader([{ role: 'class_teacher', status: 'active' }])).toBe(false);
    expect(isLeader([{ role: 'dos', status: 'suspended' }])).toBe(false);
  });
});

const membership = (role: string, status = 'active') => ({ institution_id: 1, institution_name: 'Maple', role, status });

describe('isStaff', () => {
  it('is true for an active teaching or leadership role', () => {
    expect(isStaff([membership('subject_teacher')])).toBe(true);
    expect(isStaff([membership('student'), membership('headteacher')])).toBe(true);
  });

  it('is false for students, parents and suspended staff', () => {
    expect(isStaff([membership('student')])).toBe(false);
    expect(isStaff([membership('parent')])).toBe(false);
    expect(isStaff([membership('class_teacher', 'suspended')])).toBe(false);
    expect(isStaff([])).toBe(false);
  });
});

describe('homeFor', () => {
  it.each([
    ['student', 'My Learning'],
    ['teacher', 'My Classroom'],
    ['parent', 'My Children'],
    ['institution', 'School Command Centre'],
    ['admin', 'Platform Command Centre'],
  ])('gives a %s the "%s" home', (role, title) => {
    expect(homeFor(role).title).toBe(title);
  });

  it('falls back to the learner home for an unknown role', () => {
    expect(homeFor('something-new').title).toBe('My Learning');
  });
});

describe('admissionsSchools', () => {
  it('lists schools where the person leads or is the registrar', () => {
    const memberships = [
      { institution_id: 1, institution_name: 'Alpha', role: 'registrar', status: 'active' },
      { institution_id: 2, institution_name: 'Beta', role: 'subject_teacher', status: 'active' },
      { institution_id: 3, institution_name: 'Gamma', role: 'headteacher', status: 'suspended' },
      { institution_id: 4, institution_name: 'Delta', role: 'dos', status: 'active' },
    ];
    expect(admissionsSchools(memberships)).toEqual([
      { id: 1, name: 'Alpha' },
      { id: 4, name: 'Delta' },
    ]);
  });
});

describe('librarySchools', () => {
  it('lists schools whose library the person keeps: its leaders and its librarian', () => {
    const memberships = [
      { institution_id: 1, institution_name: 'Alpha', role: 'librarian', status: 'active' },
      { institution_id: 2, institution_name: 'Beta', role: 'subject_teacher', status: 'active' },
      { institution_id: 3, institution_name: 'Gamma', role: 'deputy', status: 'active' },
    ];
    expect(librarySchools(memberships)).toEqual([
      { id: 1, name: 'Alpha' },
      { id: 3, name: 'Gamma' },
    ]);
  });
});

describe('leaderSchools', () => {
  it('lists each school the person actively leads, once', () => {
    const memberships = [
      { institution_id: 1, institution_name: 'Alpha', role: 'headteacher', status: 'active' },
      { institution_id: 1, institution_name: 'Alpha', role: 'dos', status: 'active' },
      { institution_id: 2, institution_name: 'Beta', role: 'registrar', status: 'active' },
      { institution_id: 3, institution_name: 'Gamma', role: 'deputy', status: 'pending' },
      { institution_id: 4, institution_name: 'Delta', role: 'deputy', status: 'active' },
    ];
    expect(leaderSchools(memberships)).toEqual([
      { id: 1, name: 'Alpha' },
      { id: 4, name: 'Delta' },
    ]);
  });
});

describe('accommodationSchools', () => {
  it('lists only the schools where the person is an active headteacher, deputy or director of studies', () => {
    const memberships = [
      { institution_id: 1, institution_name: 'Alpha', role: 'dos', status: 'active' },
      { institution_id: 2, institution_name: 'Beta', role: 'exam_officer', status: 'active' },
      { institution_id: 3, institution_name: 'Gamma', role: 'counselor', status: 'active' },
      { institution_id: 4, institution_name: 'Delta', role: 'headteacher', status: 'pending' },
      { institution_id: 5, institution_name: 'Epsilon', role: 'deputy', status: 'active' },
    ];
    expect(accommodationSchools(memberships)).toEqual([
      { id: 1, name: 'Alpha' },
      { id: 5, name: 'Epsilon' },
    ]);
  });
});

describe('libraryReviewSchools', () => {
  it('lists the schools whose library the person reviews: active headteachers, deputies and directors of studies', () => {
    const memberships = [
      { institution_id: 1, institution_name: 'Alpha', role: 'headteacher', status: 'active' },
      { institution_id: 2, institution_name: 'Beta', role: 'subject_teacher', status: 'active' },
      { institution_id: 3, institution_name: 'Gamma', role: 'dos', status: 'left' },
    ];
    expect(libraryReviewSchools(memberships)).toEqual([{ id: 1, name: 'Alpha' }]);
  });
});

describe('schemeSchools', () => {
  it('lists the schools where the person writes schemes of work, and whether they approve them there', () => {
    const memberships = [
      { institution_id: 1, institution_name: 'Alpha', role: 'subject_teacher', status: 'active' },
      { institution_id: 2, institution_name: 'Beta', role: 'class_teacher', status: 'active' },
      { institution_id: 3, institution_name: 'Gamma', role: 'dos', status: 'active' },
      { institution_id: 4, institution_name: 'Delta', role: 'registrar', status: 'active' },
      { institution_id: 5, institution_name: 'Epsilon', role: 'exam_officer', status: 'active' },
      { institution_id: 6, institution_name: 'Zeta', role: 'headteacher', status: 'left' },
      { institution_id: 7, institution_name: 'Eta', role: 'student', status: 'active' },
    ];
    expect(schemeSchools(memberships)).toEqual([
      { id: 1, name: 'Alpha', approves: false },
      { id: 2, name: 'Beta', approves: false },
      { id: 3, name: 'Gamma', approves: true },
    ]);
  });
});

describe('coCurricularSchools', () => {
  it('lists only the schools whose co-curricular programme the person runs: headteacher, deputy or director of studies', () => {
    const memberships = [
      { institution_id: 1, institution_name: 'Alpha', role: 'headteacher', status: 'active' },
      { institution_id: 2, institution_name: 'Beta', role: 'subject_teacher', status: 'active' },
      { institution_id: 3, institution_name: 'Gamma', role: 'counselor', status: 'active' },
      { institution_id: 4, institution_name: 'Delta', role: 'dos', status: 'suspended' },
      { institution_id: 5, institution_name: 'Epsilon', role: 'ict_admin', status: 'active' },
    ];
    expect(coCurricularSchools(memberships)).toEqual([{ id: 1, name: 'Alpha' }]);
  });
});
