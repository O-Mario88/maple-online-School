import { Platform } from 'react-native';

const mockState = jest.fn();
jest.mock('expo-network', () => ({ getNetworkStateAsync: () => mockState(), NetworkStateType: { CELLULAR: 'CELLULAR', WIFI: 'WIFI' } }));

// eslint-disable-next-line import/first -- load after mocks
import { onMobileData } from './mobile-data';

describe('on mobile data', () => {
  const os = Platform.OS;
  afterEach(() => {
    Platform.OS = os;
  });

  it('asks a phone for its connection', async () => {
    Platform.OS = 'android';
    mockState.mockResolvedValue({ type: 'CELLULAR' });
    await expect(onMobileData()).resolves.toBe(true);
    mockState.mockResolvedValue({ type: 'WIFI' });
    await expect(onMobileData()).resolves.toBe(false);
    mockState.mockRejectedValue(new Error('no permission'));
    await expect(onMobileData()).resolves.toBe(false);
  });

  it('reads a browser connection type where the browser reports one', async () => {
    Platform.OS = 'web';
    Object.defineProperty(globalThis.navigator, 'connection', { value: { type: 'cellular' }, configurable: true });
    await expect(onMobileData()).resolves.toBe(true);
    Object.defineProperty(globalThis.navigator, 'connection', { value: undefined, configurable: true });
    await expect(onMobileData()).resolves.toBe(false);
  });
});
