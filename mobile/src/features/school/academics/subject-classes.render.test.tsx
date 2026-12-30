import { fireEvent, render, screen } from '@testing-library/react-native';

import { academicStructure } from '@/mock/school-academics';

import type { StructureLive } from './structure';
import { StreamsTab } from './StructureTabs';
import { SubjectClassBox } from './SubjectClassBox';

const teachers = [
  { id: 1, name: 'Timothy Ssali', checked: true },
  { id: 2, name: 'Ursula Akello', checked: false },
];
const s1 = academicStructure.streams.find((x) => x.name === 'S1 East')!;
const s = {
  ...academicStructure,
  teachers,
  streams: [{ ...s1, name: 'S1', enrolled: 3 }],
  subject_classes: [{ id: 7, name: 'Mathematics S1', level_id: s1.level_id, stream_id: s1.id, stream: 'S1', subject_id: 2, subject: 'Mathematics', teacher_id: 1, teacher: 'Timothy Ssali', curriculum: 'Uganda CBC', learners: 3 }],
};
const save = jest.fn();
const live = { save } as unknown as StructureLive;

describe('a school gives a class its subject and teacher', () => {
  beforeEach(() => save.mockReset().mockResolvedValue(null));

  it('lists who teaches each subject to each stream, for the level shown', async () => {
    const open = jest.fn();
    await render(<StreamsTab s={s} onOpen={jest.fn()} onSubjectClass={open} />);
    expect(screen.getByText('Who teaches each subject to each stream')).toBeTruthy();
    expect(screen.getByText('Mathematics S1')).toBeTruthy();
    expect(screen.getAllByText('Uganda CBC').length).toBe(1);
    await fireEvent.press(screen.getByText('Add Subject Class'));
    expect(open).toHaveBeenLastCalledWith(0);
    await fireEvent.press(screen.getByText('Mathematics S1'));
    expect(open).toHaveBeenLastCalledWith(7);
    await fireEvent.press(screen.getByText('Primary (P4–P7)'));
    expect(screen.queryByText('Mathematics S1')).toBeNull();
    expect(screen.getByText('No subject classes here yet.')).toBeTruthy();
  });

  it('gives a stream a subject it takes and a checked teacher, with its learners', async () => {
    const close = jest.fn();
    await render(<SubjectClassBox s={s} id={0} live={live} onClose={close} />);
    // The school's one stream is chosen already. A subject it has a class for isn't offered again.
    await fireEvent.press(screen.getByLabelText('Subject: none chosen'));
    expect(screen.queryByLabelText('Mathematics (MTC-101)')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Biology (BIO-201)'));
    expect(screen.getByText('Core in S1. The approved Uganda CBC syllabus is attached.')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Teacher: none chosen'));
    expect(screen.queryByLabelText('Ursula Akello')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Timothy Ssali'));
    expect(screen.getByRole('checkbox', { name: 'All 3 learners of S1 take this subject' })).toBeChecked();
    await fireEvent.press(screen.getByText('Add subject class'));
    expect(save).toHaveBeenCalledWith('subjectClass', 0, { stream_id: s1.id, subject_id: 9, teacher_id: 1, all_learners: true });
    expect(close).toHaveBeenCalled();
  });

  it('asks for what is missing, and says why the school was refused', async () => {
    const close = jest.fn();
    await render(<SubjectClassBox s={s} id={0} live={live} onClose={close} />);
    await fireEvent.press(screen.getByText('Add subject class'));
    expect(screen.getByText('Choose the stream, the subject and the teacher.')).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
    save.mockResolvedValue('S1 already has a class for Biology.');
    await fireEvent.press(screen.getByLabelText('Subject: none chosen'));
    await fireEvent.press(screen.getByLabelText('Biology (BIO-201)'));
    await fireEvent.press(screen.getByLabelText('Teacher: none chosen'));
    await fireEvent.press(screen.getByLabelText('Timothy Ssali'));
    await fireEvent.press(screen.getByText('Add subject class'));
    expect(await screen.findByText('S1 already has a class for Biology.')).toBeTruthy();
    expect(close).not.toHaveBeenCalled();
  });

  it('changes only the teacher of a class it already has', async () => {
    const two = { ...s, teachers: [...teachers, { id: 3, name: 'Tessa Nakimuli', checked: true }] };
    await render(<SubjectClassBox s={two} id={7} live={live} onClose={jest.fn()} />);
    expect(screen.getByText('Mathematics S1')).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Teacher: Timothy Ssali'));
    await fireEvent.press(screen.getByLabelText('Tessa Nakimuli'));
    await fireEvent.press(screen.getByText('Save teacher'));
    expect(save).toHaveBeenCalledWith('subjectClass', 7, { stream_id: s1.id, subject_id: 2, teacher_id: 3 });
  });
});
