/**
 * The activity page's address in a real build. An Activity of Integration answered task by task is drawn in the
 * approved design; a practical, or an activity with no tasks, is done in the workspace that takes it today, so a
 * follow-up task of that kind still opens; anything else is not found.
 */
import { render, screen } from '@testing-library/react-native';

import { LiveActivity } from './LiveActivity';

const mockPage = jest.fn();
jest.mock('./useLiveActivity', () => ({ useLiveActivity: (...a: unknown[]) => mockPage(...a) }));
jest.mock('@/features/learner/subjects/ActivityWorkspace', () => ({
  ActivityWorkspace: ({ subjectKey, activity, practical }: { subjectKey: string; activity: number; practical?: boolean }) => {
    const { Text } = jest.requireActual('react-native');
    return <Text>{`workspace ${subjectKey} ${activity} ${practical ? 'practical' : 'activity'}`}</Text>;
  },
}));

describe('the activity page’s address in a real build', () => {
  it('does a practical in the workspace that takes practicals', async () => {
    mockPage.mockReturnValue({ state: 'elsewhere', kind: 'practical' });
    await render(<LiveActivity subject="class-49" activity={40} />);
    expect(screen.getByText('workspace class-49 40 practical')).toBeTruthy();
  });

  it('does an Activity of Integration with no tasks in the workspace that takes it', async () => {
    mockPage.mockReturnValue({ state: 'elsewhere', kind: 'integration' });
    await render(<LiveActivity subject="class-49" activity={18} />);
    expect(screen.getByText('workspace class-49 18 activity')).toBeTruthy();
  });

  it('does not find a project here', async () => {
    mockPage.mockReturnValue({ state: 'elsewhere', kind: 'project' });
    await render(<LiveActivity subject="class-49" activity={41} />);
    expect(screen.getAllByText('Page not found').length).toBeGreaterThan(0);
  });
});
