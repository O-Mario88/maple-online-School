/**
 * System Operations as the Go API answers it for the last 24 hours, for the adapter's and the page's tests: four
 * half-hourly latency readings and two hourly throughput readings, the latest figures, two queues, two rooms and two
 * incidents, one moved on by an admin.
 */
import type { components } from '@/lib/api/schema';

export type OpsApi = components['schemas']['OpsPage'];

const points = (n: number, last: number) => [...Array.from({ length: n - 1 }, () => 0), last];

export const OPS_API: OpsApi = {
  window: '24h',
  read_at: '2026-10-26T20:30:00Z',
  labels: ['00:00', '04:00', '08:00', '12:00', '16:00', '20:00', ''],
  series: {
    latency_p50: points(48, 52),
    latency_p95: points(48, 85),
    latency_p99: points(48, 190),
    conn_active: points(48, 10.65),
    conn_idle: points(48, 6),
    conn_waiting: points(48, 1.2),
    throughput: points(24, 2668),
    error_rate: points(24, 0.45),
    quality_good: points(24, 78),
    quality_fair: points(24, 15),
    quality_poor: points(24, 7),
  },
  readings: { pg_active: 12, pg_max: 20, pg_pool: 42, pg_query_ms: 1.2, pg_lag: 0, jobs_pending: 312, jobs_failed: 7, jobs_avg_min: 1.2, rtt_ms: 86, loss: 0.4, throughput: 2460, error_rate: 0.12 },
  totals: { processed: 24810, rooms: 1248, participants: 18320 },
  changes: { latency: -32, throughput: 18, error_rate: -64, processed: 18, pending: -45, failed: -78, avg_duration: -36 },
  queries: [
    { query: 'SELECT classes', avg_ms: 12 },
    { query: 'SELECT users', avg_ms: 9 },
  ],
  queues: [
    { name: 'transcription', jobs: 8420 },
    { name: 'digest', jobs: 5210 },
  ],
  rooms: [
    { room: 'room_8f2a1', title: 'Mathematics - P5', teacher: 'Agnes N.', students: 28, region: 'Africa (UG)', rtt_ms: 72, loss: 0.3 },
    { room: 'room_7a6e2', title: 'Physics - S5', teacher: 'Grace M.', students: 36, region: 'Africa (TZ)', rtt_ms: 182, loss: 1.6 },
  ],
  incidents: [
    { ref: 'INC-2041', severity: 'Warning', title: 'High API latency detected', service: 'Go API', started_at: '2026-10-26T11:32:00Z', status: 'Investigating', trail: [] },
    {
      ref: 'INC-2040',
      severity: 'Info',
      title: 'River job retry spike',
      service: 'Job Queues',
      started_at: '2026-10-26T10:18:00Z',
      status: 'Monitoring',
      trail: [{ from: 'Investigating', to: 'Monitoring', by: 'Amina Kato', at: '2026-10-26T12:05:00Z' }],
    },
  ],
  playbook: ['Who to page', 'How to fail over LiveKit', 'How to drain River queues'],
};
