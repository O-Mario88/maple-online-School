/**
 * The Project-Based Learning standards in the project builder: each standard says whether the brief meets it, and the
 * guidelines' starting points fill an empty brief or rubric and step aside once the teacher has written their own.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { emptyForm, type ActivityForm } from './activity-form';
import { pblCriteria, stageMilestones } from './pbl-standards';
import { ProjectStandardsCard } from './ProjectStandardsCard';

describe('the project standards card', () => {
  it('marks each of the seven standards met or to add, in words', async () => {
    await render(<ProjectStandardsCard form={emptyForm('project')} set={jest.fn()} />);
    expect(screen.getByText('2 of 7 standards met')).toBeTruthy();
    expect(screen.getByLabelText('Driving question: to add')).toBeTruthy();
    expect(screen.getByLabelText('Critique and revision: met')).toBeTruthy();
    expect(screen.getByText('Write the open question the project answers.')).toBeTruthy();
  });

  it('starts the milestones and the rubric from the guidelines, then steps aside', async () => {
    const set = jest.fn();
    const form = emptyForm('project');
    const { rerender } = await render(<ProjectStandardsCard form={form} set={set} />);
    await fireEvent.press(screen.getByText('Start milestones from the seven stages'));
    expect(set).toHaveBeenLastCalledWith({ project: { ...form.project, milestones: stageMilestones() } });
    await fireEvent.press(screen.getByText('Start the rubric from the five criteria'));
    expect(set).toHaveBeenLastCalledWith({ criteria: pblCriteria() });

    const written: ActivityForm = { ...form, criteria: pblCriteria(), project: { ...form.project, milestones: stageMilestones() } };
    await rerender(<ProjectStandardsCard form={written} set={set} />);
    expect(screen.queryByText('Start milestones from the seven stages')).toBeNull();
    expect(screen.queryByText('Start the rubric from the five criteria')).toBeNull();
  });
});
