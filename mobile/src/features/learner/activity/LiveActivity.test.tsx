/**
 * The activity page's address in a real build. An Activity of Integration answered task by task is drawn in the
 * approved design; a practical, or an activity with no tasks, is done in the workspace that takes it today, so a
 * follow-up task of that kind still opens; anything else is not found.
 */
import { render, renderHook, screen } from '@testing-library/react-native';

import { mock } from '@/mock';

import { useSampleActivity } from './activity-sample';
import { LiveActivity } from './LiveActivity';

const mockPage = jest.fn();
const mockMe = jest.fn((): { data?: { id: number } } => ({ data: { id: 7 } }));
jest.mock('@/lib/auth/auth-context', () => ({ useMe: () => mockMe() }));
const mockRead = jest.fn((..._a: unknown[]): unknown => null);
jest.mock('@/lib/work/unsent', () => ({ readUnsent: (...a: unknown[]) => mockRead(...a), keepUnsent: () => true, dropUnsent: () => undefined }));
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

describe('work this device kept for the learner', () => {
  const ready = async () => {
    const { view, actions } = (await renderHook(() => useSampleActivity(mock.learner.activityPage, 'start'))).result.current;
    mockPage.mockReturnValue({ state: 'ready', view, actions, camera: null });
    return view.draft;
  };

  it('is on the page when they come back, and is not called saved', async () => {
    const draft = await ready();
    const base = { work: draft, answers: [] };
    mockRead.mockReturnValue({ base, work: { ...draft, understand: { task: 'Choose maize or beans', information: '' } }, answers: [] });
    await render(<LiveActivity subject="class-49" activity={103} />);
    expect(mockRead).toHaveBeenCalledWith(7, 'activity.class-49.103');
    expect(screen.getByDisplayValue('Choose maize or beans')).toBeTruthy();
    expect(screen.getByText('Saved on this device')).toBeTruthy();
    expect(screen.queryByText('Draft saved')).toBeNull();
  });

  it('is left out when it is nothing this page can read', async () => {
    await ready();
    mockRead.mockReturnValue({ base: null, work: 'half' });
    await render(<LiveActivity subject="class-49" activity={103} />);
    expect(screen.queryByText('Saved on this device')).toBeNull();
  });

  it('waits until it is known whose it is', async () => {
    await ready();
    mockMe.mockReturnValueOnce({});
    await render(<LiveActivity subject="class-49" activity={103} />);
    expect(screen.queryByText('Learner work')).toBeNull();
  });
});
