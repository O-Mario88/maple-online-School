/**
 * The learner's Library on a phone, rendered as a new learner sees it: nothing read yet, nothing
 * assigned. Audit defect RT-001 (crash on every phone) is recorded as a known failure until it is fixed;
 * when the fix lands this test starts passing, Jest reports the `failing` test as an error, and it is
 * turned into a normal test.
 */
import { render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { libraryHubFrom } from '@/lib/library/hub-from-api';

const mockEmptyHub = libraryHubFrom({ items: [], continueReading: [], assigned: [], mediaBase: '' });

jest.mock('@/lib/mock', () => ({ mockData: () => null }));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useMe: () => ({ data: { id: 1, role: 'student', full_name: 'Test Learner', memberships: [], children: [] }, isPending: false, error: null }),
}));
jest.mock('@/lib/library/live', () => ({
  ...jest.requireActual('@/lib/library/live'),
  useLiveLibraryHub: () => ({ pending: false, error: null, hub: { ...mockEmptyHub, hero: 1 } }),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useLocalSearchParams: () => ({}),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

// eslint-disable-next-line import/first -- the route must load after the mocks above
import LibraryHubScreen from '@/app/(app)/learn/library';

describe('Library on a phone for a new learner', () => {
  it('shows the library instead of crashing (RT-001)', async () => {
    await render(
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <LibraryHubScreen />
      </SafeAreaProvider>,
    );
    expect(screen.getAllByText(/library/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/nothing in progress yet/i)).toBeTruthy();
  });
});
