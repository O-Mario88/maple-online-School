/** A promotion's notice opens the page at the decision, and leaves the page alone afterwards. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { AtNotice } from './AtNotice';

const mockBring = jest.fn();
const mockSetParams = jest.fn();
let mockParams: { show?: string } = {};
jest.mock('expo-router', () => ({ router: { setParams: (...a: unknown[]) => mockSetParams(...a) }, useLocalSearchParams: () => mockParams }));
jest.mock('@/components/shell/bring-into-view', () => ({ useBringIntoView: () => [{ current: null }, mockBring] }));

const draw = () => <AtNotice><Text>Liam’s promotion</Text></AtNotice>;
const laidOut = (height: number) => fireEvent(screen.getByTestId('at-notice'), 'layout', { nativeEvent: { layout: { height, width: 300, x: 0, y: 0 } } });

beforeEach(() => {
  jest.useFakeTimers();
  mockBring.mockReset();
  mockSetParams.mockReset();
  mockParams = {};
});
afterEach(() => jest.useRealTimers());

it('moves nothing when the page is opened from the menu', async () => {
  await render(draw());
  await laidOut(300);
  expect(mockBring).not.toHaveBeenCalled();
});

it('goes to the card once it is drawn, follows it while the cards above load, then stops', async () => {
  mockParams = { show: 'promotion' };
  await render(draw());
  await laidOut(0);
  expect(mockBring).not.toHaveBeenCalled();
  await laidOut(300);
  const first = mockBring.mock.calls.length;
  expect(first).toBeGreaterThan(0);
  await laidOut(301);
  expect(mockBring.mock.calls.length).toBeGreaterThan(first);
  expect(mockSetParams).not.toHaveBeenCalled();
  await act(async () => jest.advanceTimersByTime(5000));
  expect(mockSetParams).toHaveBeenCalledWith({ show: undefined });
});
