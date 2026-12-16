import { router } from 'expo-router';

import { leaveExam } from './ExamParts';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn() },
}));

describe('leaving the exam', () => {
  beforeEach(() => jest.clearAllMocks());

  it('goes back where the learner came from', () => {
    (router.canGoBack as jest.Mock).mockReturnValue(true);
    leaveExam();
    expect(router.back).toHaveBeenCalled();
  });

  // Replacing closes the exam, so the sitting left part-way is kept as it closes; a push would leave it open.
  it('replaces an exam opened directly with the past papers', () => {
    (router.canGoBack as jest.Mock).mockReturnValue(false);
    leaveExam();
    expect(router.replace).toHaveBeenCalledWith('/learn/past-papers');
    expect(router.push).not.toHaveBeenCalled();
  });
});
