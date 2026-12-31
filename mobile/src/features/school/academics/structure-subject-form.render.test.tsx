import { fireEvent, render, screen } from '@testing-library/react-native';

import * as schoolAdmin from '@/mock/school-admin';

import type { StructureLive } from './structure';
import { SubjectForm } from './StructureSubjectForm';

jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), useRouter: () => ({ push: jest.fn() }) }));

const sample = schoolAdmin.structure;
const O_LEVEL = 2;
const maths = sample.subjects.find((s) => s.code === 'MTC-101');

function liveWith(arrange?: StructureLive['arrange']): StructureLive {
  return { chooseYear: jest.fn(), save: jest.fn(async () => null), closing: jest.fn(), closeTerm: jest.fn(), yearMove: null, moveUp: jest.fn(), exportSheet: jest.fn(), exporting: false, importTemplate: jest.fn(async () => ''), roster: jest.fn(async () => []), arrange };
}

describe('a subject’s form on Academic Structure', () => {
  it('opens the arrangements of a subject the school arranges for a learner', async () => {
    const open = jest.fn();
    const onClose = jest.fn();
    await render(<SubjectForm s={sample} level={O_LEVEL} id={maths?.id ?? 0} live={liveWith((name) => (name === maths?.curriculum_name ? open : undefined))} onClose={onClose} />);
    await fireEvent.press(screen.getByLabelText('Arrange Mathematics for a learner who needs it'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('lists the subjects arranged for one learner under Map Subject, and opens one with its arrangements', async () => {
    const open = jest.fn();
    await render(<SubjectForm s={sample} level={O_LEVEL} id={0} live={liveWith((name) => (name === 'General Science' ? open : undefined))} onClose={jest.fn()} />);
    expect(screen.getByText('Arranged for one learner at a time, never offered to a whole class.')).toBeTruthy();
    expect(screen.getByText('Sign Language')).toBeTruthy();
    await fireEvent.press(screen.getByText('General Science'));
    expect(screen.getAllByText('Arranged for a learner who needs it, never offered to a whole class.').length).toBeGreaterThan(0);
    await fireEvent.press(screen.getByLabelText('Arrange General Science for a learner who needs it'));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('offers no arrangements for a subject that is not arranged, or to a person who may not arrange', async () => {
    await render(<SubjectForm s={sample} level={O_LEVEL} id={maths?.id ?? 0} live={liveWith(() => undefined)} onClose={jest.fn()} />);
    expect(screen.queryByText('Arrange for a Learner')).toBeNull();
    screen.unmount();
    await render(<SubjectForm s={sample} level={O_LEVEL} id={maths?.id ?? 0} live={liveWith()} onClose={jest.fn()} />);
    expect(screen.queryByText('Arrange for a Learner')).toBeNull();
    expect(screen.getByText('Open the curriculum')).toBeTruthy();
  });
});
