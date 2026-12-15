/**
 * The exact place a learner left a book on this device: the page and how far down it. Maple's own record
 * (the library progress's last_position) keeps the page, and follows the learner to every device; this
 * keeps the line on the page, so the same device opens exactly where they stopped. It holds nothing
 * private: the web keeps it in the browser's storage, the phone apps in their secure store.
 */
import { Platform } from 'react-native';

import type { ReadingSpot } from './reader-view';

const key = (item: string) => `maple.spot.${item.replace(/[^A-Za-z0-9._-]/g, '')}`;

function parse(raw: string | null): ReadingSpot | null {
  if (!raw) return null;
  try {
    const spot = JSON.parse(raw) as Partial<ReadingSpot>;
    if (typeof spot.page !== 'number' || typeof spot.offset !== 'number') return null;
    if (!Number.isFinite(spot.page) || spot.page < 1 || spot.offset < 0 || spot.offset > 1) return null;
    return { page: Math.round(spot.page), offset: spot.offset };
  } catch {
    return null;
  }
}

/** Where the learner left a book on this device, or null. */
export async function savedSpot(item: string): Promise<ReadingSpot | null> {
  try {
    if (Platform.OS === 'web') return parse(window.localStorage.getItem(key(item)));
    const SecureStore = await import('expo-secure-store');
    return parse(await SecureStore.getItemAsync(key(item)));
  } catch {
    return null;
  }
}

/** Keeps where the learner is in a book on this device; a failure only loses the line on the page. */
export async function saveSpot(item: string, spot: ReadingSpot): Promise<void> {
  const value = JSON.stringify({ page: spot.page, offset: spot.offset });
  try {
    if (Platform.OS === 'web') {
      window.localStorage.setItem(key(item), value);
      return;
    }
    const SecureStore = await import('expo-secure-store');
    await SecureStore.setItemAsync(key(item), value);
  } catch {
    // Storage full or unavailable: the page is still kept by Maple's own record.
  }
}
