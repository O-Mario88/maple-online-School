import {
  type ApiResource,
  foldersFromApi,
  formatSize,
  networkFromApi,
  nextClass,
  phoneMenuFromCounts,
  requestFromApi,
  publicFromApi,
  queryFromChoices,
  addedLabel,
  resourceFromApi,
  sharingRows,
  statsFromCounts,
  storageFromApi,
} from './library-data';

const counts = {
  total: 1842,
  textbook: 432,
  past_paper: 1248,
  lesson_plan: 356,
  scheme_of_work: 128,
  department: 213,
  multimedia: 89,
  uploads: 67,
  shared_with_teachers: 412,
};

const paper: ApiResource = {
  id: 'a',
  title: 'P7 English Past Paper 2024',
  format: 'PDF',
  size_bytes: 4.2 * 1024 * 1024,
  kind: 'past_paper',
  level: 'primary',
  subject_id: null,
  folder_id: 3,
  cover_url: '/api/v1/library/items/a/thumbnail/',
  added_at: '2026-12-14T10:00:00Z',
  downloads: 2,
  shares: { all_teachers: false, department: [], teachers: [], classes: [], parents: [] },
};

const fractions = {
  id: 'p',
  title: 'Fractions Made Simple',
  format: 'Video',
  size_bytes: null,
  kind: 'video' as const,
  cover_url: null,
  recommended_to: [] as number[],
};

describe('the school library page on the API', () => {
  it('writes sizes as the design does', () => {
    expect(formatSize(12.5 * 1024 * 1024)).toBe('12.5 MB');
    expect(formatSize(1024 * 1024)).toBe('1.0 MB');
    expect(formatSize(3.4 * 1024 ** 3)).toBe('3.4 GB');
    expect(formatSize(2048)).toBe('2 KB');
    expect(formatSize(0)).toBe('0 KB');
  });

  it('counts resources by kind in the design’s six tiles and the phone’s menu', () => {
    expect(statsFromCounts(counts).map((s) => [s.value, s.label])).toEqual([
      ['1,842', 'Total Resources'],
      ['432', 'Textbooks'],
      ['1,248', 'Past Papers'],
      ['356', 'Lesson Plans'],
      ['128', 'Schemes of Work'],
      ['213', 'Department Resources'],
    ]);
    expect(phoneMenuFromCounts(counts).map((m) => `${m.title}: ${m.count}`)).toEqual([
      'Textbooks: 432 resources',
      'Past Papers: 1,248 resources',
      'Lesson Plans: 356 resources',
      'Schemes of Work: 128 resources',
      'Department Resources: 213 resources',
      'Multimedia: 89 resources',
      'My Uploads: 67 resources',
      'Shared with Teachers: 412 resources',
    ]);
    expect(phoneMenuFromCounts({ ...counts, uploads: 1 })[6].count).toBe('1 resource');
  });

  it('shows folders with how many they hold', () => {
    expect(
      foldersFromApi([
        { id: 1, name: 'Past Papers', tone: 'red', folders: 12 },
        { id: 2, name: 'Department', tone: 'blue', folders: 1 },
      ]),
    ).toEqual([
      { id: 1, name: 'Past Papers', count: '12 folders', tone: 'red' },
      { id: 2, name: 'Department', count: '1 folder', tone: 'blue' },
    ]);
  });

  it('draws a resource with its format, size, kind and cover', () => {
    expect(resourceFromApi(paper, 'https://api.example.org/')).toMatchObject({
      id: 'a',
      format: 'PDF',
      size: '4.2 MB',
      kind: 'Past Paper',
      cover: { uri: 'https://api.example.org/api/v1/library/items/a/thumbnail/' },
    });
    expect(resourceFromApi({ ...paper, cover_url: null }, 'https://x').cover).toBeUndefined();
  });

  it('draws Maple’s public resources as Maple’s, with the class each is recommended to', () => {
    const p = publicFromApi({ ...fractions, recommended_to: [7] }, 'https://x', [{ id: 7, name: 'S1 East' }]);
    expect(p.resource).toMatchObject({ title: 'Fractions Made Simple', format: 'Video', size: 'Video', kind: 'Video', owner: 'Maple Public Library' });
    expect(p.recommendedTo).toBe('S1 East');
    expect(publicFromApi({ ...fractions, kind: '' }, 'https://x', []).resource.kind).toBe('Textbook');
    expect(publicFromApi(fractions, 'https://x', []).recommendedTo).toBeUndefined();
  });

  it('shows storage as used of the allowance', () => {
    expect(storageFromApi({ used_bytes: 3.4 * 1024 ** 3, allowance_gb: 5 })).toEqual({ used: '3.4 GB', total: '5 GB', percent: 68 });
    expect(storageFromApi({ used_bytes: 10, allowance_gb: 0 })).toEqual({ used: '0 KB', total: '0 GB', percent: 100 });
  });

  it('turns the design’s filters into the API’s query', () => {
    expect(
      queryFromChoices(
        { type: 'Past Papers', subject: 'English', grade: 'Lower Secondary', dept: 'Sciences', sort: 'Sort: Most used', search: ' maths ' },
        [{ id: 4, name: 'English' }],
        [{ id: 9, name: 'Sciences' }],
      ),
    ).toEqual({ kind: 'past_paper', subject: 4, level: 'lower_secondary', department: 9, sort: 'used', q: 'maths' });
    expect(
      queryFromChoices({ type: 'All Resource Types', subject: 'All Subjects', grade: 'All Grade Levels', dept: 'All Departments', sort: 'Sort: Latest', search: '' }, [], []),
    ).toEqual({});
  });

  it('says when a resource was added: today, yesterday or its date', () => {
    const now = new Date('2026-12-14T15:00:00+03:00');
    expect(addedLabel('2026-12-14T08:00:00+03:00', now)).toBe('Today');
    expect(addedLabel('2026-12-13T23:00:00+03:00', now)).toBe('Yesterday');
    expect(addedLabel('2026-10-18T17:00:00+03:00', now)).toBe('18 Oct 2026');
  });

  it('names the school’s departments on the Shared With card', () => {
    const names = ['Sciences', 'Languages', 'Humanities', 'Mathematics'].map((name, id) => ({ id, name }));
    expect(sharingRows(names)[1].body).toBe('Sciences, Languages, Humanities...');
    expect(sharingRows(names.slice(0, 2))[1].body).toBe('Sciences, Languages');
    expect(sharingRows([]).map((r) => r.title)).toEqual(['All Teachers', 'By Department', 'Specific Teachers', 'Students (Read Only)', 'Parents (Read Only)']);
  });

  it('recommends to the next class each time, as the design does', () => {
    const classes = [
      { id: 1, name: 'Primary 5A' },
      { id: 2, name: 'Primary 5B' },
    ];
    expect(nextClass(classes, [])).toEqual(classes[0]);
    expect(nextClass(classes, [1])).toEqual(classes[1]);
    expect(nextClass(classes, [2])).toEqual(classes[0]);
    expect(nextClass([], [])).toBeUndefined();
  });
});

describe('other schools and access requests', () => {
  const at = (month: number, day: number, hour: number, minute: number) => new Date(2026, month, day, hour, minute).toISOString();

  it('draws another school’s resource as a card with the school that holds it', () => {
    const card = networkFromApi(
      { id: 'n2', title: 'P7 Mock Examinations 2025', format: 'PDF', size_bytes: 6.4 * 1024 * 1024, kind: 'past_paper', level: 'primary', cover_url: null, school: { id: 9, name: 'Green Valley School' }, request: null },
      'https://api.example',
    );
    expect(card).toEqual({ id: 'n2', title: 'P7 Mock Examinations 2025', format: 'PDF', size: '6.4 MB', kind: 'Past Paper', cover: undefined, owner: 'Green Valley School' });
  });

  it('draws a request with its conversation, Maple answering as the Maple admin', () => {
    const q = requestFromApi({
      id: 7,
      direction: 'outgoing',
      status: 'approved',
      requested_at: at(9, 21, 10, 2),
      resource: { id: 'n1', title: 'S4 Physics Revision Videos', kind: 'video' },
      school: { id: 4, name: 'Kisubi High School' },
      thread: [
        { from: { id: 2, name: 'Kampala Hill School', maple: false }, text: 'We would like these.', sent_at: at(9, 21, 10, 2) },
        { from: { id: 0, name: 'Maple', maple: true }, text: 'Approved.', sent_at: at(9, 21, 14, 40) },
      ],
    });
    expect(q).toEqual({
      id: '7',
      direction: 'outgoing',
      resource: 'S4 Physics Revision Videos',
      kind: 'Video',
      school: 'Kisubi High School',
      status: 'Approved',
      when: 'Oct 21, 2026',
      thread: [
        { from: 'Kampala Hill School', text: 'We would like these.', when: 'Oct 21, 10:02 AM' },
        { from: 'Maple Admin', text: 'Approved.', when: 'Oct 21, 2:40 PM' },
      ],
    });
  });

  it('names a declined request and an unknown kind plainly', () => {
    const q = requestFromApi({ id: 8, direction: 'incoming', status: 'declined', requested_at: at(11, 1, 0, 5), resource: { id: 'x', title: 'Notes', kind: '' }, school: { id: 3, name: 'Sunrise' }, thread: [] });
    expect([q.status, q.kind, q.when]).toEqual(['Declined', 'Textbook', 'Dec 1, 2026']);
  });
});
