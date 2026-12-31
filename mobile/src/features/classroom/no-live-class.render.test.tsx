import { render, screen } from '@testing-library/react-native';

import LiveRoomScreen from '@/app/(app)/learn/live-room';
import ClassroomScreen from '@/app/classroom/[slug]';

jest.mock('@/lib/mock', () => ({ mockData: () => null }));
jest.mock('@/features/classroom/ClassroomView', () => ({ ClassroomView: () => null }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({ slug: 'p7-maths-revision-bootcamp', session: 'p7-maths-revision-bootcamp' }),
}));

// Acceptance audit A105: the address of the design's sample room opened it for anyone signed in.
it.each([
  ['the learner’s live room', LiveRoomScreen, 'Back to Live Classes'],
  ['the live classroom', ClassroomScreen, 'Go home'],
])('%s shows no sample class on a real build', async (_, Page, way) => {
  await render(<Page />);
  expect(screen.getByText("This class isn't live")).toBeTruthy();
  expect(screen.getByText(way)).toBeTruthy();
});
