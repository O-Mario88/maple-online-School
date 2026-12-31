/** Fault A58: one of the month's five free lessons is used by a lesson with something to watch, once it has opened. */
import { render } from '@testing-library/react-native';

let mockState: unknown;
const mockCount = jest.fn();
jest.mock('expo-router', () => ({ router: {}, usePathname: () => '/learn/lesson', useLocalSearchParams: () => ({ id: '9' }) }));
jest.mock('@/lib/mock', () => ({ DESIGN_DATA: false, mockData: () => null }));
jest.mock('@/lib/access/access-context', () => ({ useCountOpened: (...a: unknown[]) => mockCount(...a), useRecheckPlan: () => undefined }));
jest.mock('./lesson-api', () => ({ useLessonPage: () => mockState }));
jest.mock('./teacher-lesson-api', () => ({ useTeacherLessonPage: () => mockState }));
jest.mock('./ClassQuestions', () => ({ useClassPanels: () => null }));
jest.mock('./LessonViews', () => ({ LessonBody: () => null }));

// eslint-disable-next-line import/first -- the route must load after the mocks above
import LessonScreen from '@/app/(app)/learn/lesson';

test.each([
  ['a recording', { status: 'ready', id: 9, page: { play: { kind: 'recording' } } }, 9],
  ['a video kept elsewhere', { status: 'ready', id: 9, page: { play: { kind: 'link' } } }, 9],
  ['a live class, counted by the week as it is joined', { status: 'ready', id: 9, page: { play: { kind: 'live', start: '' } } }, null],
  ['a lesson with no video yet', { status: 'ready', id: 9, page: { play: { kind: 'none' } } }, null],
  ['a lesson still loading', { status: 'loading' }, null],
  ['a lesson that is not there', { status: 'missing' }, null],
])('%s', async (_, state, counted) => {
  mockState = state;
  await render(<LessonScreen />);
  expect(mockCount).toHaveBeenLastCalledWith('/learn/lesson', counted);
});
