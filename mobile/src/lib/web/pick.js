/**
 * react-native-web's prop filter (modules/pick), with each element's accessibilityState first turned
 * into the ARIA attributes its role allows (aria-state.ts), so checked, selected, expanded, busy and
 * disabled reach screen readers on the web. metro.config.js routes react-native-web's own imports of
 * modules/pick here, on the web only.
 */
import upstreamPick from 'react-native-web/dist/modules/pick';

import { ariaFromState } from './aria-state';

export default function pick(obj, list) {
  return upstreamPick(ariaFromState(obj), list);
}
