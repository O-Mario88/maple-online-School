import { boxesOf, lineNote, marksToSave, type SheetLearner } from './marks-sheet';

const learner = (over: Partial<SheetLearner> = {}): SheetLearner => ({ student: 1, name: 'Liam', classwork: null, exam: null, whole: null, published: false, work: null, ...over });

describe('the marks sheet', () => {
  test('starts from the term’s work where no mark stands, and from the mark where one does', () => {
    const work = { classwork: 17.6, exam: 72, waiting: 0 };
    expect(boxesOf(learner({ work }), undefined)).toEqual({ classwork: '17.6', exam: '72' });
    expect(boxesOf(learner({ work, classwork: 15, exam: 60 }), undefined)).toEqual({ classwork: '15', exam: '60' });
    expect(boxesOf(learner({ work }), { classwork: '16' })).toEqual({ classwork: '16', exam: '72' });
  });

  test('leaves the boxes of a whole mark empty and says what it is', () => {
    const l = learner({ whole: 88.3, work: { classwork: 17, exam: null, waiting: 0 } });
    expect(boxesOf(l, undefined)).toEqual({ classwork: '', exam: '' });
    expect(lineNote(l, undefined)).toBe('The mark is 88.3 out of 100. Fill in both boxes to replace it.');
  });

  test('saves new and changed marks only, and never a learner whose card is published', () => {
    const learners = [
      learner({ student: 1, classwork: 15, exam: 60 }), // as it stands
      learner({ student: 2, work: { classwork: 17, exam: 72, waiting: 0 } }), // from their work
      learner({ student: 3, work: { classwork: 12, exam: null, waiting: 0 } }), // no exam yet, and untouched
      learner({ student: 4, whole: 88.3 }),
      learner({ student: 5, classwork: 10, exam: 40, published: true }),
    ];
    expect(marksToSave(learners, { 5: { exam: '70' } })).toEqual({ entries: [{ student: 2, classwork: 17, exam: 72 }], problem: null });
    expect(marksToSave(learners, { 1: { exam: '80' } }).entries).toEqual([{ student: 1, classwork: 15, exam: 80 }, { student: 2, classwork: 17, exam: 72 }]);
  });

  test('names the learner whose boxes the teacher left wrong or half filled', () => {
    const learners = [learner({ work: { classwork: 12, exam: null, waiting: 0 } }), learner({ student: 2, name: 'Sarah' })];
    expect(marksToSave(learners, { 1: { classwork: '13' } }).problem).toBe('Liam needs both classwork and an exam mark.');
    expect(marksToSave(learners, { 2: { classwork: '21', exam: '60' } }).problem).toBe('Sarah: classwork is from 0 to 20 and the exam from 0 to 80.');
    expect(marksToSave(learners, { 2: { classwork: '', exam: '' } }).problem).toBeNull();
  });

  test('says where a learner’s boxes came from and what is still to come', () => {
    expect(lineNote(learner({ published: true, classwork: 1, exam: 2 }), undefined)).toBe('Their report card is published, so this mark is locked.');
    expect(lineNote(learner({ published: true, whole: 95 }), undefined)).toBe('The mark is 95 out of 100. Their report card is published, so this mark is locked.');
    expect(lineNote(learner({ work: { classwork: 17, exam: 72, waiting: 0 } }), undefined)).toBe('From this term’s marked work. Not saved yet.');
    expect(lineNote(learner({ work: { classwork: 17, exam: null, waiting: 2 } }), undefined)).toBe('From this term’s marked work. Not saved yet. 2 pieces are waiting to be marked.');
    expect(lineNote(learner({ work: { classwork: null, exam: null, waiting: 1 } }), undefined)).toBe('1 piece is waiting to be marked.');
    expect(lineNote(learner({ classwork: 15, exam: 60 }), undefined)).toBeUndefined();
  });
});
