import type { QueuedScan } from '@/lib/school/scanner-design';

/** Web: the scans a scanner saved offline, kept in the browser so a reload doesn't lose them until they are sent. */
const keyFor = (school: number) => `maple.qr-scans.${school}`;

export function loadQueue(school: number): QueuedScan[] {
  try {
    const parsed: unknown = JSON.parse(globalThis.localStorage?.getItem(keyFor(school)) ?? '[]');
    return Array.isArray(parsed) ? (parsed as QueuedScan[]) : [];
  } catch {
    return [];
  }
}

export function saveQueue(school: number, queue: readonly QueuedScan[]): void {
  try {
    globalThis.localStorage?.setItem(keyFor(school), JSON.stringify(queue));
  } catch {
    // The queue stays in memory for this session; it is sent as soon as the scanner is back online.
  }
}
