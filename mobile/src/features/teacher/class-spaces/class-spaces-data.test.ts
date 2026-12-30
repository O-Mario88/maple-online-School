import {
  buildWeekStrip,
  fillPercent,
  filterAndSortSpaces,
  fromApi,
  inviteShareMessage,
  uniqueSubjects,
  uniqueTerms,
} from './class-spaces-data';

describe('teacher class spaces helpers', () => {
  it('computes capacity fill percentages safely', () => {
    expect(fillPercent(32, 50)).toBe(64);
    expect(fillPercent(60, 50)).toBe(100);
    expect(fillPercent(0, 0)).toBe(0);
  });

  it('builds a 7-day Monday-Sunday week strip', () => {
    const strip = buildWeekStrip('2026-10-05');
    expect(strip.days).toHaveLength(7);
    expect(strip.days[0].short).toBe('Mon');
    expect(strip.days[6].short).toBe('Sun');
  });

  it('maps API payload, filters by status/subject/term/search, and sorts cleanly', () => {
    const vm = fromApi({
      counts: { active: 2, draft: 1, archived: 0, total_students: 50, subjects_count: 2, avg_coverage: 73 },
      school_classes: [
        { id: 112, title: 'Mathematics', grade_level: 'S1', subject: 'Mathematics', school: 'Hill School', students_count: 3, term_title: 'Term 1', term_starts: '2027-02-02', term_ends: '2027-04-30' },
      ],
      needs_class: true,
      classes: [{ id: 112, title: 'Mathematics', grade_level: 'S1', subject: 'Mathematics', school: 'Hill School', term_title: 'Term 1', term_dates: '2 Feb – 30 Apr' }],
      grade_levels: ['S1'],
      subjects: ['Mathematics'],
      term_title: 'Term 1',
      term_dates: '2 Feb – 30 Apr',
      referral_url: 'https://maple.school/upgrade?ref=sarah',
      spaces: [
        {
          id: 1,
          title: 'O-Level Mathematics',
          grade_level: 'O-Level',
          subject: 'Mathematics',
          term_title: 'Term 3 (2026)',
          term_dates: '1 Oct – 20 Dec',
          capacity: 50,
          students_count: 32,
          curriculum_coverage: 84,
          join_method: 'code',
          join_code: '482 915',
          join_url: 'https://maple.school/join/482915',
          status: 'active',
          thumb_url: '/api/v1/site/images/m.jpg',
          created_at: '2026-10-01T08:00:00Z',
          updated_at: '2026-10-02T08:00:00Z',
          marks_class: 96,
        },
        {
          id: 2,
          title: 'Holiday Bootcamp',
          grade_level: 'Mixed',
          subject: 'Science',
          term_title: 'Holiday 2026',
          term_dates: '5 Jan – 6 Feb',
          capacity: 50,
          students_count: 18,
          curriculum_coverage: 62,
          join_method: 'whatsapp',
          join_code: '901 447',
          join_url: 'https://maple.school/join/901447',
          status: 'active',
          thumb_url: '',
          created_at: '2026-10-02T08:00:00Z',
          updated_at: '2026-10-04T08:00:00Z',
        },
        {
          id: 3,
          title: 'A-Level Prep',
          grade_level: 'A-Level',
          subject: 'Mathematics',
          term_title: 'Term 1 (2027)',
          term_dates: '2 Feb – 30 Apr',
          capacity: 35,
          students_count: 0,
          curriculum_coverage: 15,
          join_method: 'code',
          join_code: '512 804',
          join_url: 'https://maple.school/join/512804',
          status: 'draft',
          thumb_url: '',
          created_at: '2026-10-03T08:00:00Z',
          updated_at: '2026-10-03T08:00:00Z',
        },
      ],
    });

    expect(uniqueTerms(vm.spaces)).toEqual(['All Terms', 'Term 3 (2026)', 'Holiday 2026', 'Term 1 (2027)', 'Term 1']);
    expect(uniqueSubjects(vm.spaces)).toEqual(['All Subjects', 'Mathematics', 'Science']);
    expect(filterAndSortSpaces(vm.spaces, 'all', '', 'All Subjects', 'All Terms', 'recent').map((s) => s.id)).toEqual([2, 3, 1, -112]);
    expect(filterAndSortSpaces(vm.spaces, 'active', '', 'All Subjects', 'All Terms', 'coverage').map((s) => s.id)).toEqual([1, 2, -112]);
    expect(filterAndSortSpaces(vm.spaces, 'active', '901', 'All Subjects', 'All Terms', 'recent').map((s) => s.id)).toEqual([2]);
    expect(filterAndSortSpaces(vm.spaces, 'active', '', 'Mathematics', 'All Terms', 'recent').map((s) => s.id)).toEqual([1, -112]);

    // The class the school gave stands in the list with its learners and term, and the box starts on it.
    expect(vm.spaces.find((s) => s.schoolClass)).toMatchObject({ schoolClass: { id: 112, school: 'Hill School' }, studentsCount: 3, termTitle: 'Term 1', termDates: '2 Feb – 30 Apr', joinCode: '' });
    // Both a class and a space made on one lead to their marks.
    expect(vm.spaces.map((s) => s.marksClass)).toEqual([96, undefined, undefined, 112]);
    expect(vm.box).toMatchObject({ needsClass: true, classes: [{ id: 112, label: 'Mathematics · S1 · Mathematics' }], terms: [{ label: 'Term 1', dates: '2 Feb – 30 Apr' }] });

    expect(inviteShareMessage(vm.spaces[0])).toContain('482 915');
    expect(inviteShareMessage(vm.spaces[0])).toContain('https://maple.school/join/482915');
  });
});
