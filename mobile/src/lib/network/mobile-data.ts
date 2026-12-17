/**
 * Whether the device is on mobile data, for "Download lessons on Wi-Fi only". On a phone the system says;
 * a browser says only where it reports the connection type (Chrome on Android), so elsewhere a browser
 * counts as not on mobile data. When the system can't tell, the download goes ahead.
 */
import * as Network from 'expo-network';
import { Platform } from 'react-native';

type BrowserNavigator = { connection?: { type?: string } };

export async function onMobileData(): Promise<boolean> {
  if (Platform.OS === 'web') return (globalThis.navigator as BrowserNavigator | undefined)?.connection?.type === 'cellular';
  try {
    return (await Network.getNetworkStateAsync()).type === Network.NetworkStateType.CELLULAR;
  } catch {
    return false;
  }
}
