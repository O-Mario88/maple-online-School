import { activityFromApi, cardView, doneFromSignoffs, marksFromApi, MODERATION, stepOf, termLabel, verifyLink } from './report-cards-data';

const learner = (over: Partial<Parameters<typeof marksFromApi>[0][number]> = {}) => ({
  id: 5,
  name: 'Daniel Okello',
  admission: 'MLP-UG-2026-004812',
  mark: 86,
  grade: 'A',
  status: 'submitted' as const,
  comment: '',
  moderated: false,
  published: false,
  proposed: null,
  ...over,
});

describe('the marks table from the API', () => {
  it('numbers the class’s learners with their admission number, class, mark, grade and status', () => {
    const rows = marksFromApi([learner(), learner({ id: 7, name: 'Peter Atim', admission: 'P4A-005', mark: 48, grade: 'D', status: 'needs_review' })], 'Primary 4A');
    expect(rows).toEqual([
      { n: 1, name: 'Daniel Okello', adm: 'MLP-UG-2026-004812', cls: 'P4A', marks: 86, grade: 'A', status: 'Submitted' },
      { n: 2, name: 'Peter Atim', adm: 'P4A-005', cls: 'P4A', marks: 48, grade: 'D', status: 'Needs Review' },
    ]);
  });

  it('shows a learner with no mark yet as pending, with no mark or grade', () => {
    const [row] = marksFromApi([learner({ mark: null, grade: '', status: 'pending', admission: '' })], 'Primary 4A');
    expect(row).toMatchObject({ marks: null, grade: '—', status: 'Pending', adm: '—' });
  });
});

describe('the sign-offs', () => {
  it('names the design’s steps that are signed', () => {
    expect(doneFromSignoffs([{ step: 'moderation', by: 'Dr. James Mukasa', at: '2026-12-14T08:00:00Z' }])).toEqual(['Subject Moderation']);
  });
  it('knows each step by its title', () => {
    expect(stepOf('Subject Moderation')).toBe('moderation');
    expect(stepOf('Class Teacher Approval')).toBe('class_teacher');
    expect(stepOf('Head Teacher Approval')).toBe('head_teacher');
    expect(stepOf('Something else')).toBeUndefined();
  });
});

describe('the recent activity', () => {
  const now = new Date('2026-12-14T15:00:00Z');
  it('says when each happened and marks publishing apart', () => {
    expect(
      activityFromApi(
        [
          { kind: 'marks', title: 'Primary 4A Mathematics marks entered', at: '2026-12-14T07:24:00Z' },
          { kind: 'publish', title: 'Primary 4A report cards published', at: '2026-10-18T06:00:00Z' },
        ],
        now,
      ),
    ).toEqual([
      { title: 'Primary 4A Mathematics marks entered', when: 'Today, 10:24 AM', icon: 'check', tone: 'green' },
      { title: 'Primary 4A report cards published', when: 'Oct 18, 2026, 9:00 AM', icon: 'megaphone', tone: 'purple' },
    ]);
  });
});

describe('the term', () => {
  it('reads as the design writes it', () => {
    expect(termLabel({ name: 'Term 3 2026', start: '2026-10-15' })).toBe('Term 3, 2026');
    expect(termLabel(null)).toBe('');
  });
});

const card = {
  school: 'Kampala Hill School',
  title: 'TERM 3 2026 REPORT CARD',
  year: 2026,
  learner: { id: 5, name: 'Daniel Okello', admission: 'MLP-UG-2026-004812' },
  class: 'Primary 4A',
  term: 'Term 3 2026',
  subjects: [{ name: 'Mathematics', mark: 86, grade: 'A', comment: 'Consistent and strong' }],
  average: 82.67,
  grade: 'A',
  position: 3,
  size: 10,
  comment: 'Daniel shows strong analytical thinking.',
  teacher: { name: 'Mrs. A. Namaganda', date: '2026-12-14', signature: '/media/sig-teacher' },
  head: { name: '', date: '', signature: '' },
  seal: 'https://files.example/seal.png',
  published: true,
  published_at: '2026-12-14T09:00:00Z',
  verification: 'MLP-2026-T3-MLP-UG-2026-0-7KQ2M',
  scale: "Maple's primary scale, not a national one",
  not_assessed: [],
  edition: 1,
  verify_path: '/verify?id=MLP-2026-T3-MLP-UG-2026-0-7KQ2M',
};
const absolute = (url: string) => (url.startsWith('/') ? `https://api.example${url}` : url);

describe('the report card preview', () => {
  it('lays the card out as the design does', () => {
    const v = cardView(card, { absolute, origin: 'https://maple.example' });
    expect(v.school).toBe('Kampala Hill School');
    expect(v.year).toBe('ACADEMIC YEAR 2026');
    expect(v.info).toEqual([
      ['Student Name:', 'Daniel Okello'],
      ['Admission No:', 'MLP-UG-2026-004812'],
      ['Class:', 'Primary 4A'],
      ['Term:', 'Term 3, 2026'],
    ]);
    expect(v.rows).toEqual([['Mathematics', '86', 'A', 'Consistent and strong']]);
    expect(v.average).toEqual(['82.67', 'A']);
    expect(v.position).toBe('3 / 10');
    expect(v.teacher).toEqual({ name: 'Mrs. A. Namaganda', date: 'Dec 14, 2026', sig: { uri: 'https://api.example/media/sig-teacher' } });
    expect(v.head).toEqual({ name: '', date: '', sig: undefined });
    expect(v.seal).toEqual({ uri: 'https://files.example/seal.png' });
    expect(v.verification).toBe('MLP-2026-T3-MLP-UG-2026-0-7KQ2M');
    expect(v.qr).toEqual({ uri: expect.stringMatching(/^data:image\/svg\+xml/) });
  });

  it('shows moderation as still to do until it is signed, never with a green tick', () => {
    expect(MODERATION.map((m) => [m.icon, m.iconTone])).toEqual([['alert', 'orange'], ['alert', 'orange'], ['alert', 'orange']]);
  });

  it('names the academic year the school put the term in', () => {
    expect(termLabel({ name: 'Term 1', start: '2026-12-07', year: 2027 })).toBe('Term 1, 2027');
  });

  it('has no Learning Passport ID or QR code before the card is published', () => {
    const v = cardView({ ...card, published: false, published_at: null, verification: '', verify_path: '', position: 0, seal: '' }, { absolute, origin: '' });
    expect(v.verification).toBe('Issued when the card is published');
    expect(v.qr).toBeUndefined();
    expect(v.seal).toBeUndefined();
    expect(v.position).toBe('—');
  });

  it('says a card published before Maple signed report cards has no Learning Passport ID', () => {
    const v = cardView({ ...card, verification: '', verify_path: '' }, { absolute, origin: '' });
    expect(v.verification).toBe('None: published before Maple signed report cards');
    expect(v.qr).toBeUndefined();
  });
});

describe('the QR code’s link', () => {
  it('opens Maple’s check on the site, or carries the bare ID where there is no site address', () => {
    expect(verifyLink('/verify?id=MLP-X', 'MLP-X', 'https://maple.example/')).toBe('https://maple.example/verify?id=MLP-X');
    expect(verifyLink('/verify?id=MLP-X', 'MLP-X', '')).toBe('MLP-X');
  });
});
