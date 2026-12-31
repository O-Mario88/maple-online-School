/**
 * The page colour a learner last chose to read in, kept on this device for every book. It says nothing about the
 * learner: the web keeps it in the browser's storage, the phone apps in their secure store.
 */
import { Platform } from 'react-native';

import type { Appearance } from './pdf-pages-props';

const KEY = 'maple.reader.colour';
const COLOURS: readonly string[] = ['light', 'sepia', 'dark'] satisfies Appearance[];

/** The colour kept on this device, or null when none was chosen. */
export async function keptPageColour(): Promise<Appearance | null> {
  try {
    const kept = Platform.OS === 'web' ? window.localStorage.getItem(KEY) : await (await import('expo-secure-store')).getItemAsync(KEY);
    return kept !== null && COLOURS.includes(kept) ? (kept as Appearance) : null;
  } catch {
    return null;
  }
}

/** Keeps the colour chosen; a failure only means the next book opens in light. */
export async function keepPageColour(colour: Appearance): Promise<void> {
  try {
    if (Platform.OS === 'web') window.localStorage.setItem(KEY, colour);
    else await (await import('expo-secure-store')).setItemAsync(KEY, colour);
  } catch {
    // Storage full or unavailable.
  }
}
