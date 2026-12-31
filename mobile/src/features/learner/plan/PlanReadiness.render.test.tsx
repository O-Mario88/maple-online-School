/** My Plan's skills and exam readiness card (Edwin, 25 Dec 2026). */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { PlanReadiness } from './PlanReadiness';

const subjects = [
  { key: 'bio', name: 'Biology', mastered: 2, total: 10, next: 'Respiration' },
  { key: 'geo', name: 'Geography', mastered: 0, total: 1, next: '' },
];

describe('skills and exam readiness on My Plan', () => {
  it('shows readiness with its figures and each subject’s skills, and opens the Skill Tree', async () => {
    const open = jest.fn();
    await render(<PlanReadiness skills={{ readiness: { label: 'Progressing well', summary: 'Steady progress.', coverage: 92, passRate: 67 }, subjects }} wide onOpenTree={open} />);
    for (const words of ['Progressing well', '92% of topics assessed so far', '67% of required past papers passed', '2 of 10 skills mastered', 'Next: Respiration', '0 of 1 skill mastered']) expect(screen.getByText(words)).toBeTruthy();
    expect(screen.getAllByText(/^Next:/)).toHaveLength(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Open My Skill Tree' }));
    expect(open).toHaveBeenCalled();
  });

  it('leaves the pass rate out where no past paper is required', async () => {
    await render(<PlanReadiness skills={{ readiness: { label: 'More evidence needed', summary: '', coverage: 10, passRate: null }, subjects: [] }} wide={false} onOpenTree={jest.fn()} />);
    expect(screen.getByText('More evidence needed')).toBeTruthy();
    expect(screen.queryByText(/past papers passed/)).toBeNull();
  });
});
