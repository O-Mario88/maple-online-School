/** The live class on a phone has a navy bar at the very top: the phone's own clock and battery must be light on it, and only while it is in front. */
import { render, screen } from '@testing-library/react-native';

import { teacherHost } from '@/mock/teacher-host';

import { HostPhone } from './HostViews';

let mockInFront = true;
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }), useIsFocused: () => mockInFront, router: { push: jest.fn() } }));
jest.mock('expo-status-bar', () => ({ StatusBar: ({ style }: { style: string }) => require('react').createElement('status-bar', { testID: 'status-bar', style }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 0, left: 0, right: 0 }) }));
jest.mock('./WhiteboardStage', () => ({ WhiteboardStage: () => null }));

it('shows light icons over the navy bar while the class is in front', async () => {
  mockInFront = true;
  await render(<HostPhone h={teacherHost} />);
  expect(screen.getByTestId('status-bar').props.style).toBe('light');
});

it('leaves the icons alone once another page is in front', async () => {
  mockInFront = false;
  await render(<HostPhone h={teacherHost} />);
  expect(screen.queryByTestId('status-bar')).toBeNull();
});
