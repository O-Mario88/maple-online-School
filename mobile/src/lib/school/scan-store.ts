import { File, Paths } from 'expo-file-system';

import type { QueuedScan } from '@/lib/school/scanner-design';

/**
 * Phones and tablets: the scans a scanner saved offline, kept in the app's own documents so they survive the app
 * closing until they are sent. Web: lib/school/scan-store.web.ts.
 */
const fileFor = (school: number) => new File(Paths.document, `qr-scans-${school}.json`);

export function loadQueue(school: number): QueuedScan[] {
  try {
    const file = fileFor(school);
    if (!file.exists) return [];
    const parsed: unknown = JSON.parse(file.textSync());
    return Array.isArray(parsed) ? (parsed as QueuedScan[]) : [];
  } catch {
    return [];
  }
}

export function saveQueue(school: number, queue: readonly QueuedScan[]): void {
  try {
    const file = fileFor(school);
    if (!file.exists) file.create();
    file.write(JSON.stringify(queue));
  } catch {
    // The queue stays in memory for this session; it is sent as soon as the scanner is back online.
  }
}
