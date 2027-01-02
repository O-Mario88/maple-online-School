import { besideFile, clockText, dueText, missingFrom, missingText, progressOf, savedText, sizeText, tabFor, takesCode, takesViva, type Typed, whenText, type WorkUpload } from './workspace';

const NOW = new Date('2026-12-21T12:00:00+03:00');
const EMPTY: Typed = { solution: '# Solution', final_answer: '', code: '', code_language: '' };
const upload = (kind: WorkUpload['kind']): WorkUpload => ({ id: 1, kind, filename: 'a', content_type: '', size_bytes: 1, duration_secs: 0, created_at: '', path: '' });

test('when work is due', () => {
  expect(dueText('2026-12-21T23:59:00+03:00', NOW)).toBe('Due today 23:59');
  expect(dueText('2026-12-22T08:00:00+03:00', NOW)).toBe('Due tomorrow 08:00');
  expect(dueText('2026-12-20T23:59:00+03:00', NOW)).toBe('Was due yesterday 23:59');
  expect(dueText(null, NOW)).toBe('No due date');
  expect(whenText('2026-12-21T11:42:00+03:00', NOW)).toBe('today at 11:42');
});

test('when it was saved', () => {
  expect(savedText('2026-12-21T11:59:30+03:00', NOW)).toBe('Saved just now');
  expect(savedText('2026-12-21T09:05:00+03:00', NOW)).toBe('Saved 09:05');
  expect(savedText('2026-12-20T09:05:00+03:00', NOW)).toBe('Saved yesterday 09:05');
  expect(savedText(null, NOW)).toBe('Saved as you type');
});

test('sizes, lengths and progress', () => {
  expect([sizeText(500), sizeText(236 * 1024), sizeText(1.8 * 1024 * 1024)]).toEqual(['500 B', '236 KB', '1.8 MB']);
  expect([clockText(42), clockText(75.4), clockText(-1)]).toEqual(['0:42', '1:15', '0:00']);
  expect(progressOf([{ done: true }, { done: true }, { done: true }, { done: false }])).toEqual({ done: 3, total: 4, percent: 75 });
  expect(progressOf([]).percent).toBe(0);
});

const NONE = { required: false, alone: false };
const BOTH = { required: true, alone: false };
const SPOKEN = { required: true, alone: true };
test('what is missing before work can go in', () => {
  expect(missingFrom(EMPTY, [], BOTH)).toEqual(['work', 'viva']);
  expect(missingFrom({ ...EMPTY, solution: '# Solution\nx = 10' }, [], BOTH)).toEqual(['viva']);
  expect(missingFrom(EMPTY, [upload('scan'), upload('voice')], BOTH)).toEqual([]);
  expect(missingFrom({ ...EMPTY, code: 'print(1)' }, [], NONE)).toEqual([]);
  expect(missingText(['viva'])).toBe('Record your viva, then submit.');
  // Work set as a viva: the recording is all of it.
  expect(missingFrom(EMPTY, [], SPOKEN)).toEqual(['viva']);
  expect(missingFrom(EMPTY, [upload('voice')], SPOKEN)).toEqual([]);
  expect(missingFrom({ ...EMPTY, solution: 'x = 10' }, [], SPOKEN)).toEqual(['viva']);
  // A newer recording that is not with Maple yet holds the work back, or the older one would go in without a word.
  expect(missingFrom(EMPTY, [upload('voice')], SPOKEN, true)).toEqual(['unsent']);
  expect(missingFrom(EMPTY, [], BOTH, true)).toEqual(['work', 'unsent']);
  expect(missingText(['unsent'])).toBe('Your viva is not sent yet. Send it or remove it, then submit.');
  expect(missingText(['work', 'unsent'])).toBe('Add your work and send your viva, then submit.');
});

test('each file opens where it is changed', () => {
  const file = (key: string, kind: 'text' | 'image' | 'audio') => ({ key, kind, name: '', content_type: '', size_bytes: 0, pages: 0, duration_secs: 0, added_at: null, path: '' });
  expect([file('solution', 'text'), file('scans', 'image'), file('upload-3', 'audio'), file('upload-4', 'image')].map(tabFor)).toEqual(['text', 'scanner', 'viva', 'files']);
});

test('code is offered only where the work can be code', () => {
  const work = { subject: 'Mathematics', code: '', expected_output: '' };
  expect(takesCode(work)).toBe(false);
  expect(takesCode({ ...work, subject: 'Information and Communication Technology' })).toBe(true);
  expect(takesCode({ ...work, subject: 'Computer Science' })).toBe(true);
  expect(takesCode({ ...work, expected_output: '55' })).toBe(true);
  expect(takesCode({ ...work, code: 'print(1)' })).toBe(true);
});

test('the viva is offered only where the teacher asked for one or it is recorded', () => {
  const viva = { required: false, alone: false, max_seconds: 60, frame: '', tips: [] };
  expect(takesViva({ viva, uploads: [] })).toBe(false);
  expect(takesViva({ viva: { ...viva, required: true }, uploads: [] })).toBe(true);
  expect(takesViva({ viva, uploads: [upload('voice')] })).toBe(true);
});

test('opening one file brings the others of its kind, in the order the page lists them', () => {
  const upload = (id: number, kind: 'scan' | 'file') => ({ id, kind, filename: `f${id}.jpg`, content_type: 'image/jpeg', size_bytes: 1, duration_secs: 0, created_at: '2027-01-01T08:00:00Z', path: `/u/${id}` });
  const work = { uploads: [upload(1, 'scan'), upload(2, 'file'), upload(3, 'scan')], files: [] };
  expect(besideFile(work, '/u/3').map((f) => f.name)).toEqual(['Page 1.jpg', 'Page 2.jpg']);
  expect(besideFile(work, '/u/2').map((f) => f.path)).toEqual(['/u/2']);
  expect(besideFile(work, '/elsewhere')).toEqual([]);
});
