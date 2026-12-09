/**
 * The QR Scanner's calls to the Go API: sending one scan, and fetching the badges to print. A scan that can't reach
 * the API (no network) answers "offline", so the scanner keeps it and sends it later; the API counts it once.
 */
import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import type { QueuedScan } from '@/lib/school/scanner-design';

type Outcome = components['schemas']['ScanOutcome'];

export type Sent = { kind: 'answered'; outcome: Outcome } | { kind: 'offline' } | { kind: 'refused'; message: string };

export async function sendScan(school: number, scan: QueuedScan): Promise<Sent> {
  const { name: _name, ...body } = scan;
  try {
    const { data, error, response } = await api.POST('/api/v1/schools/{school}/scanner/scans/', { params: { path: { school } }, body });
    if (data) return { kind: 'answered', outcome: data };
    if (response.status >= 500) return { kind: 'offline' };
    const detail = (error as { detail?: string } | undefined)?.detail;
    return { kind: 'refused', message: detail ?? 'The scan was not accepted.' };
  } catch {
    return { kind: 'offline' };
  }
}

export async function fetchBadges(school: number) {
  const { data, error } = await api.GET('/api/v1/schools/{school}/badges/', { params: { path: { school } } });
  if (error || !data) throw new Error((error as { detail?: string } | undefined)?.detail ?? 'Could not load the badges.');
  return data.results;
}
