/**
 * System Operations from the Go API (GET /api/v1/command/ops/) as the design draws it: the charts with the window's
 * axis labels, the database, job queue and live-room panels from the latest figures and totals, the queues in the
 * design's colours, the incidents numbered with their start in Kampala time and their timeline, and the six tiles,
 * whose values the page works out from these. Also the design's window names in the API's words and the playbook.
 */
import type { CommandData } from '@/features/command/kit/CommandRoute';
import type { IncidentRow } from '@/mock/command-center/ops';
import { Maple } from '@/constants/maple';
import { Palette } from '@/constants/palette';

import type { OpsApi } from './ops-sample';

type O = CommandData['ops'];

const KAMPALA = 'Africa/Kampala';
const monthDay = (at: Date) => at.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: KAMPALA });
const time24 = (at: Date) => at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: KAMPALA });
const moment = (at: string) => `${monthDay(new Date(at))}, ${time24(new Date(at))}`;

/** The design's windows by the name its select shows, in the API's words, and what a change is compared with. */
const WINDOWS = {
  'Last 24 hours': { api: '24h', previous: '24h' },
  'Last 7 days': { api: '7d', previous: '7 days' },
  'Last hour': { api: '1h', previous: 'hour' },
} as const;
type WindowName = keyof typeof WINDOWS;
export const WINDOW_NAMES = Object.keys(WINDOWS) as WindowName[];
type ApiWindow = OpsApi['window'];

export const windowOf = (name: string): ApiWindow => WINDOWS[name as WindowName]?.api ?? '24h';
const previousOf = (w: ApiWindow) => Object.values(WINDOWS).find((x) => x.api === w)?.previous ?? '24h';

/** The queues' bars in the design's order of colours. */
const QUEUE_COLORS = [Maple.blue, Maple.successText, Maple.blue, Maple.warning, Maple.blueLine, Palette.red400b, Maple.borderStrong] as const;

/** The six tiles as the design lays them out; the page works out each one's value. */
function tiles(w: ApiWindow): O['stats'] {
  return [
    { label: 'Platform Status', value: '', icon: 'check', tone: 'green', valueTone: 'green' },
    { label: 'Go API Latency (p95)', value: '', good: true, caption: `vs. previous ${previousOf(w)}`, icon: 'globe', tone: 'blue' },
    { label: 'PostgreSQL', value: '', icon: 'database', tone: 'green', valueTone: 'green' },
    { label: 'River Job Queues', value: '', caption: 'jobs processed (24h)', icon: 'people', tone: 'purple' },
    { label: 'LiveKit (WebRTC)', value: '', icon: 'video', tone: 'blue', valueTone: 'green' },
    { label: 'Active Incidents', value: '', icon: 'alert', tone: 'orange' },
  ];
}

/** The playbook as the design's button says it. */
export function playbookLine(items: readonly string[]): string {
  return `Playbook: ${items.map((t) => t.charAt(0).toLowerCase() + t.slice(1)).join(', ')}.`;
}

export function opsDesign(api: OpsApi): { ops: O; trails: Readonly<Record<string, readonly string[]>> } {
  const r = (m: string) => api.readings[m] ?? 0;
  const s = api.series;
  const incidents: IncidentRow[] = api.incidents.map((i, n) => ({ n: n + 1, id: i.ref, severity: i.severity, title: i.title, service: i.service, time: moment(i.started_at), status: i.status }));
  const trails = Object.fromEntries(api.incidents.map((i) => [i.ref, i.trail.map((t) => `${t.from} → ${t.to} by ${t.by}, ${moment(t.at)}`)]));
  const c = api.changes;
  const ops: O = {
    stats: tiles(api.window),
    hours: api.labels,
    latency: { p50: s.latency_p50, p95: s.latency_p95, p99: s.latency_p99 },
    throughput: s.throughput,
    errorRate: s.error_rate,
    pg: { active: r('pg_active'), max: r('pg_max'), pool: r('pg_pool'), queryMs: r('pg_query_ms'), lag: r('pg_lag') },
    connections: { active: s.conn_active, idle: s.conn_idle, waiting: s.conn_waiting },
    topQueries: api.queries.map((q) => ({ q: q.query, ms: q.avg_ms })),
    river: { processed: api.totals.processed, pending: r('jobs_pending'), failed: r('jobs_failed'), avgMin: r('jobs_avg_min') },
    queues: api.queues.map((q, n) => ({ name: q.name, jobs: q.jobs, color: QUEUE_COLORS[n % QUEUE_COLORS.length] })),
    livekit: { rooms: api.totals.rooms, participants: api.totals.participants, rtt: r('rtt_ms'), loss: r('loss') },
    quality: { good: s.quality_good, fair: s.quality_fair, poor: s.quality_poor },
    incidents,
    rooms: api.rooms.map((x) => ({ room: x.room, title: x.title, teacher: x.teacher, students: x.students, region: x.region, rtt: x.rtt_ms, loss: x.loss })),
    windows: WINDOW_NAMES,
    figures: {
      throughput: r('throughput'),
      errorRate: r('error_rate'),
      changes: { latency: c.latency, throughput: c.throughput, errorRate: c.error_rate, processed: c.processed, pending: c.pending, failed: c.failed, avgDuration: c.avg_duration },
    },
    playbook: api.playbook,
  };
  return { ops, trails };
}
