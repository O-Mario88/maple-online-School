import { bannerDue, filterWork, subjectCards, type SubjectPractice, upNext } from './hub-data';
import type { WorkRow } from './work-data';

const row = (over: Partial<WorkRow>): WorkRow => ({
  id: '1',
  title: 'Designing a school garden',
  subject: 'S3 · Mathematics · Quadratic equations',
  kind: 'assignment',
  due: 'Today · 23:59',
  state: 'due',
  max: 20,
  stepsDone: 0,
  stepsTotal: 0,
  ...over,
});

const garden = row({ id: 'garden', state: 'draft', stepsDone: 3, stepsTotal: 4 });
const cells = row({ id: 'cells', title: 'Cell division', subject: 'S3 · Biology · Mitosis and the cell cycle', due: 'Tomorrow · 08:00' });
const rainfall = row({ id: 'rainfall', title: 'Mapping rainfall', subject: 'S3 · Geography · Weather and climate', state: 'submitted', due: 'Submitted Mon' });
const forces = row({ id: 'forces', title: 'Forces in motion', subject: 'S3 · Physics · Force, mass and acceleration', state: 'graded', due: 'Marked last week', score: 18 });
const check = row({ id: 'check', title: 'S3 Respiration — Topic Check', subject: 'S3 · Biology', kind: 'quiz', state: 'graded', due: 'Marked yesterday', score: 90, max: 100 });
const openCheck = row({ id: 'open-check', title: 'S3 Cells — Topic Check', subject: 'S3 · Biology', kind: 'quiz' });
const rows = [garden, cells, openCheck, rainfall, forces, check];
const ids = (list: readonly WorkRow[]) => list.map((w) => w.id);
const everything = { state: 'all', subject: null, kind: 'assignments', query: '' } as const;

describe('the Assignments list', () => {
  it('leaves marked topic checks to the Filter, and keeps the ones still to do', () => {
    expect(ids(filterWork(rows, everything))).toEqual(['garden', 'cells', 'open-check', 'rainfall', 'forces']);
    expect(ids(filterWork(rows, { ...everything, kind: 'checks' }))).toEqual(['open-check', 'check']);
    expect(ids(filterWork(rows, { ...everything, kind: 'all' }))).toHaveLength(6);
  });

  it('counts a draft as still due, and keeps drafts in their own tab too', () => {
    expect(ids(filterWork(rows, { ...everything, state: 'due' }))).toEqual(['garden', 'cells', 'open-check']);
    expect(ids(filterWork(rows, { ...everything, state: 'draft' }))).toEqual(['garden']);
    expect(ids(filterWork(rows, { ...everything, state: 'graded' }))).toEqual(['forces']);
  });

  it('narrows to one subject', () => {
    expect(ids(filterWork(rows, { ...everything, subject: 'Biology' }))).toEqual(['cells', 'open-check']);
  });

  it('searches titles, topics and subjects across everything, topic checks included', () => {
    expect(ids(filterWork(rows, { ...everything, query: ' respiration ' }))).toEqual(['check']);
    expect(ids(filterWork(rows, { ...everything, query: 'weather' }))).toEqual(['rainfall']);
  });
});

describe('the banner', () => {
  it('shows the first piece of work still open, and nothing when none is', () => {
    expect(upNext(rows)?.id).toBe('garden');
    expect(upNext([rainfall, forces])).toBeNull();
  });

  it('passes over work that can no longer be handed in, which is no longer counted as due either', () => {
    const missed = row({ id: 'missed', due: 'Thu 31 Dec · 00:01', closed: true });
    expect(upNext([missed, garden])?.id).toBe('garden');
    expect(upNext([missed])).toBeNull();
    expect(ids(filterWork([missed, garden], { ...everything, state: 'due' }))).toEqual(['garden']);
    expect(ids(filterWork([missed, garden], everything))).toEqual(['missed', 'garden']);
  });

  it('says work still taken late was due', () => {
    expect(bannerDue('Was due Thu 31 Dec · 00:01')).toBe('Was due Thu 31 Dec at 00:01');
    expect(bannerDue('Was due today · 08:00')).toBe('Was due today at 08:00');
  });

  it('writes when it is due as a phrase', () => {
    expect(bannerDue('Today · 23:59')).toBe('Due today at 23:59');
    expect(bannerDue('Tomorrow · 08:00')).toBe('Due tomorrow at 08:00');
    expect(bannerDue('Fri · 16:00')).toBe('Due Fri at 16:00');
    expect(bannerDue('No due date')).toBe('No due date');
  });
});

describe('the subject cards', () => {
  const subject = (name: string, over: Partial<SubjectPractice> = {}): SubjectPractice => ({
    key: name.toLowerCase(), name, level: 'S3', topics: 4, topic: '', activities: 0, exercises: 0, ...over,
  });

  it('follow the order of the learner’s work, then the rest of their subjects', () => {
    const cards = subjectCards([subject('Art'), subject('Biology'), subject('Geography'), subject('Mathematics')], rows);
    expect(cards.map((c) => c.name)).toEqual(['Mathematics', 'Biology', 'Geography', 'Art']);
  });

  it('name the class and the topic the newest activity is on, or how many topics there are', () => {
    const [maths] = subjectCards([subject('Mathematics', { topic: 'Quadratic equations', activities: 42, exercises: 1 })], rows);
    expect(maths).toMatchObject({ detail: 'S3 · Quadratic equations', activities: '42 activities', exercises: '1 exercise' });
    expect(subjectCards([subject('Art')], rows)[0].detail).toBe('S3 · 4 topics');
    expect(subjectCards([subject('Art', { topics: 1 })], rows)[0].detail).toBe('S3 · 1 topic');
  });
});
