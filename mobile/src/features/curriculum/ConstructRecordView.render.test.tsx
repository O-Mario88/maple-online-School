/**
 * A learner's construct record as the Progress page, the report card and the class's marks show it: each construct's
 * level, weight and descriptor, the subject grade once every construct has a level, and the note that it is the
 * school's record, never a UNEB result.
 */
import { render, screen } from '@testing-library/react-native';

import { type ClassConstructs, type ConstructRecord, RECORD_NOTE } from '@/lib/curriculum/construct-record';

import { ClassConstructsView, ConstructRecordView } from './ConstructRecordView';

const graded: ConstructRecord = {
  constructs: [
    {
      id: 1,
      number: 1,
      name: 'Cells and energy',
      activities: 2,
      result: { total: 25, min: 9, max: 36, level: 'outstanding' },
      weight: 4,
      descriptor: { text: 'Links how cells are built to what they do.', pages: '72' },
    },
    { id: 2, number: 2, name: 'Plants', activities: 1, result: { total: 8, min: 5, max: 20, level: 'basic' }, weight: 2, descriptor: null },
  ],
  assessed: 2,
  average_weight: 3,
  grade: 'C',
};

describe('a construct record', () => {
  it('shows each construct’s level and descriptor and the subject grade, as the school’s record', async () => {
    await render(<ConstructRecordView record={graded} />);
    expect(screen.getByText('Grade C · average weight 3.0')).toBeTruthy();
    expect(screen.getByText('Construct 1: Cells and energy')).toBeTruthy();
    expect(screen.getByText('Outstanding · weight 4 · 25 of 36 from 2 activities')).toBeTruthy();
    expect(screen.getByText('Links how cells are built to what they do.')).toBeTruthy();
    expect(screen.getByText('Assessment guidelines, p. 72')).toBeTruthy();
    expect(screen.getByText(RECORD_NOTE)).toBeTruthy();
    expect(screen.queryByText(/UNEB grade/)).toBeNull();
  });

  it('waits for every construct before giving a grade', async () => {
    const partial: ConstructRecord = { ...graded, assessed: 1, average_weight: null, grade: '', constructs: [graded.constructs[0], { ...graded.constructs[1], activities: 0, result: null, weight: 0 }] };
    await render(<ConstructRecordView record={partial} />);
    expect(screen.getByText('1 of 2 constructs assessed')).toBeTruthy();
    expect(screen.getByText('Not assessed yet')).toBeTruthy();
  });

  it('lists a class’s learners with their levels and grade for the teacher', async () => {
    const data: ClassConstructs = {
      class: 9,
      class_title: 'S5 Biology',
      subject_name: 'Biology',
      by_constructs: true,
      learners: [
        { student: 1, student_name: 'Amina K.', record: graded },
        { student: 2, student_name: 'Brian O.', record: { ...graded, constructs: graded.constructs.map((c) => ({ ...c, activities: 0, result: null, weight: 0, descriptor: null })), assessed: 0, average_weight: null, grade: '' } },
      ],
    };
    await render(<ClassConstructsView data={data} />);
    expect(screen.getByText('Amina K.')).toBeTruthy();
    expect(screen.getByLabelText('Construct 1, Outstanding')).toBeTruthy();
    expect(screen.getByText('Grade C')).toBeTruthy();
    expect(screen.getByText('No construct assessed yet')).toBeTruthy();
    expect(screen.getByText(RECORD_NOTE)).toBeTruthy();
  });
});
