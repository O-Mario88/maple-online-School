/**
 * Whether this is Maple's app on a phone (an iPhone or an Android phone), where the bottom bar and its More page are the
 * whole menu (Edwin, 1 Jan 2027). The web, iPads and Android tablets keep the menu button beside the logo.
 */
import { modelId } from 'expo-device';
import { Dimensions, Platform } from 'react-native';

import { isPhoneApp } from '@/lib/phone-device';
import { useWindowDimensions } from '@/lib/window-size';

export function usePhoneApp(): boolean {
  // Read again when the window changes: unfolding a phone gives it a tablet's screen.
  useWindowDimensions();
  return isPhoneApp({ os: Platform.OS, isPad: Platform.OS === 'ios' && Platform.isPad, modelId, screen: Dimensions.get('screen') });
}
