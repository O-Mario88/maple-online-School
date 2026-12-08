/**
 * Maple Shorts in a design build: the sample clips can be narrowed to one subject, "Full subject" opens the
 * learner's subjects rather than a sample course, and nothing calls the clips NCDC.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ShortsScreen from '@/app/(app)/learn/shorts';

const mockPush = jest.fn();

jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useLocalSearchParams: () => ({}),
  router: { push: (...a: unknown[]) => mockPush(...a), replace: jest.fn(), back: jest.fn(), setParams: jest.fn() },
}));
jest.mock('@/lib/mock', () => ({
  ...jest.requireActual('@/lib/mock'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  mockData: () => require('@/mock').mock,
}));

const draw = () =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1280, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <ShortsScreen />
    </SafeAreaProvider>,
  );

describe('Maple Shorts (design build)', () => {
  beforeEach(() => mockPush.mockClear());

  it('narrows the clips to one subject', async () => {
    await draw();
    expect(screen.getAllByText('Mathematics').length).toBeGreaterThan(0);
    await fireEvent.press(screen.getAllByText('Biology')[0]);
    expect(screen.queryByText(/Completing the square/)).toBeNull();
    expect(screen.getByText(/chlorophyll/)).toBeTruthy();
  });

  it('opens the learner’s subjects from a clip', async () => {
    await draw();
    await fireEvent.press(screen.getAllByText('Full subject')[0]);
    expect(mockPush).toHaveBeenCalledWith('/learn/subjects');
  });

  it('does not call the clips NCDC', async () => {
    await draw();
    expect(screen.queryByText(/NCDC/)).toBeNull();
  });
});
