/**
 * An Activity of Integration answered task by task opens on the learner's activity page (Edwin's design of
 * 24 Dec 2026), wherever in the subject page it was opened from; the workspace here sends the learner there and
 * leaves the subject page on its list, so going back does not send them away again.
 */
import { render, screen, waitFor } from '@testing-library/react-native';

import { ActivityWorkspace } from './ActivityWorkspace';

const mockRead = jest.fn();
const mockRouter = { push: jest.fn(), setParams: jest.fn() };
jest.mock('./subjects-api', () => ({ useLearnerActivity: (...a: unknown[]) => mockRead(...a), useActivityWork: () => ({}) }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: (...a: unknown[]) => mockRouter.push(...a), setParams: (...a: unknown[]) => mockRouter.setParams(...a) },
}));

describe('the subject page’s activity workspace', () => {
  beforeEach(() => {
    mockRouter.push.mockReset();
    mockRouter.setParams.mockReset();
  });

  it('sends an Activity of Integration with tasks to the activity page and closes it on the subject page', async () => {
    mockRead.mockReturnValue({ isPending: false, isError: false, data: { activity: { id: 31, kind: 'integration', tasks: ['Work out the profit.'] }, attempt: null, guidance: null } });

    await render(<ActivityWorkspace subjectKey="class-49" activity={31} />);

    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith('/learn/assignments/activity/class-49/31'));
    expect(mockRouter.setParams).toHaveBeenCalledWith({ activity: undefined });
    expect(mockRouter.setParams.mock.invocationCallOrder[0]).toBeLessThan(mockRouter.push.mock.invocationCallOrder[0]);
    expect(screen.getByLabelText('Loading the activity')).toBeTruthy();
  });

  it('sends nobody anywhere while the activity is still loading', async () => {
    mockRead.mockReturnValue({ isPending: true });

    await render(<ActivityWorkspace subjectKey="class-49" activity={31} />);

    expect(mockRouter.push).not.toHaveBeenCalled();
  });
});
