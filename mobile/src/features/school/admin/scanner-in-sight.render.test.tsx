/** The QR Scanner on a phone: the check-in form opens in sight, and the camera's line can be read (Android, 1 January 2027). */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Maple } from '@/constants/maple';
import { mock } from '@/mock';

import { type ScannerLive, ScannerScreen } from './Scanner';

const mockWho = jest.fn();
jest.mock('expo-router', () => ({ router: {} }));
jest.mock('./CameraFeed', () => ({ CameraFeed: () => null }));
jest.mock('@/components/shell/bring-into-view', () => ({
  ...jest.requireActual('@/components/shell/bring-into-view'),
  useNextInSight: (...a: unknown[]) => {
    mockWho(...a);
    return { current: null };
  },
}));

const live = (open: boolean): ScannerLive => ({
  school: 'A school',
  lesson: '',
  counts: { ok: 0, late: 0, denied: 0 },
  log: [],
  last: null,
  offline: false,
  pending: 0,
  toggleOffline: jest.fn(),
  sync: jest.fn(),
  cameraHint: 'Point at a badge',
  onCode: jest.fn(),
  rescan: jest.fn(),
  openManual: jest.fn(),
  manual: open ? () => <Text>the form</Text> : null,
});

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const page = (open: boolean) => (
  <SafeAreaProvider initialMetrics={metrics}>
    <ScannerScreen a={mock.schoolAdmin} live={live(open)} />
  </SafeAreaProvider>
);

it('brings the check-in form into sight when it opens', async () => {
  const drawn = await render(page(false));
  expect(mockWho).toHaveBeenLastCalledWith(null, false, false);
  await drawn.rerender(page(true));
  expect(screen.getByText('the form')).toBeTruthy();
  // Android scrolls no further than the page's height before the form was on it, so it goes again once the form is laid out.
  expect(mockWho).toHaveBeenLastCalledWith('check-in', false, true);
  await fireEvent(screen.getByText('the form'), 'layout', { nativeEvent: {} });
  expect(mockWho).toHaveBeenLastCalledWith('check-in', true, true);
  await drawn.rerender(page(false));
  await drawn.rerender(page(true));
  expect(mockWho).toHaveBeenLastCalledWith('check-in', false, true);
});

it('writes the line on the dark frame in a light colour', async () => {
  await render(page(false));
  expect(StyleSheet.flatten(screen.getByText('Point at a badge').props.style).color).toBe(Maple.blueLine);
});
