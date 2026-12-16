/**
 * Inter on the web (T-12, FP-007): the Latin WOFF2 subsets of the weights type.ts draws text in,
 * about 124 KB in all instead of 1.7 MB of TTF, shown with font-display: swap so text appears in the
 * fallback face at once and changes to Inter when it arrives. iOS and Android keep inter.ts.
 */
import { type FontFamilyDefinition, FontDisplay } from 'expo-font';

import { INTER } from './type';

/* eslint-disable @typescript-eslint/no-require-imports -- Metro bundles font files through require */
export const INTER_FAMILY: FontFamilyDefinition[] = [
  {
    fontFamily: INTER,
    fontDefinitions: [
      { path: require('@fontsource/inter/files/inter-latin-400-normal.woff2'), weight: 400, style: 'normal', display: FontDisplay.SWAP },
      { path: require('@fontsource/inter/files/inter-latin-400-italic.woff2'), weight: 400, style: 'italic', display: FontDisplay.SWAP },
      { path: require('@fontsource/inter/files/inter-latin-500-normal.woff2'), weight: 500, style: 'normal', display: FontDisplay.SWAP },
      { path: require('@fontsource/inter/files/inter-latin-600-normal.woff2'), weight: 600, style: 'normal', display: FontDisplay.SWAP },
      { path: require('@fontsource/inter/files/inter-latin-700-normal.woff2'), weight: 700, style: 'normal', display: FontDisplay.SWAP },
    ],
  },
];
/* eslint-enable @typescript-eslint/no-require-imports */
