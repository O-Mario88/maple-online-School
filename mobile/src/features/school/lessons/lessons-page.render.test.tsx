import { fireEvent, render, screen } from '@testing-library/react-native';

import * as schoolAdmin from '@/mock/school-admin';

import { LessonsDesk } from './LessonsViews';

const mockPicks: Record<string, (key: string) => void> = {};
jest.mock('@/features/command/users-growth/PickMenu', () => ({
  PickMenu: ({ label, onPick, children }: { label: string; onPick: (key: string) => void; children: React.ReactNode }) => {
    mockPicks[label.split(':')[0]] = onPick;
    return children;
  },
}));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useAuth: () => ({ state: { status: 'signedOut' }, signOut: jest.fn() }),
  useMe: () => ({ isPending: false, data: undefined }),
}));
jest.mock('@/components/shell/LearnerChrome', () => ({ NavDrawer: () => null }));

const { month } = schoolAdmin.lessons.pages;

describe('the school’s Lessons page', () => {
  it('shows every teacher with a class, and says who scheduled nothing', async () => {
    await render(<LessonsDesk a={schoolAdmin} />);
    for (const t of month.teachers) expect(screen.getAllByText(t.name).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/No lessons scheduled/)).toHaveLength(month.teachers.filter((t) => t.scheduled === 0).length);
    expect(screen.getByText(`${month.count} lessons`)).toBeTruthy();
  });

  it('shows one teacher’s lessons, then everyone’s again', async () => {
    await render(<LessonsDesk a={schoolAdmin} />);
    const [first] = month.teachers;
    await fireEvent.press(screen.getAllByText('See lessons')[0]);
    const theirs = month.lessons.filter((l) => l.teacher.id === first.id).length;
    expect(screen.getByText(theirs === 1 ? '1 lesson' : `${theirs} lessons`)).toBeTruthy();
    await fireEvent.press(screen.getByText('Show everyone'));
    expect(screen.getByText(`${month.count} lessons`)).toBeTruthy();
  });

  it('opens a held lesson with each learner’s attendance', async () => {
    await render(<LessonsDesk a={schoolAdmin} />);
    await fireEvent.press(screen.getAllByText('View')[month.lessons.findIndex((l) => l.state === 'held')]);
    expect(screen.getAllByText('Daniel Okello').length).toBeGreaterThan(0);
    expect(screen.getByText('On the register')).toBeTruthy();
  });

  it('changes the dates it covers', async () => {
    await render(<LessonsDesk a={schoolAdmin} />);
    await fireEvent.press(screen.getByLabelText('This term'));
    expect(screen.getByText(/^Term 3 2026 ·/)).toBeTruthy();
  });
});
