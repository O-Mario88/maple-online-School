/**
 * Maps live Maple Command API payloads (`overview`, `trust`, `institutions`, `ops`) onto the
 * dashboard cards rendered on Platform Admin Home (`/`).
 */

export interface CommandHomeNorthStar {
  label: string;
  value: string;
  delta?: string;
}

export interface CommandHomeTrustItem {
  id: string;
  kind: string;
  subject: string;
  ai: string;
  priority: 'urgent' | 'high' | 'medium' | 'low';
}

export interface CommandHomePipelineItem {
  school: string;
  teachersActive: number;
  learners: number;
  stage: string;
}

export interface CommandHomeOpsItem {
  label: string;
  value: string;
  ok: boolean;
}

export interface CommandHomeView {
  northStar: CommandHomeNorthStar[];
  trustQueue: CommandHomeTrustItem[];
  pipeline: CommandHomePipelineItem[];
  ops: CommandHomeOpsItem[];
}

export interface CommandHomeSources {
  overview?: {
    north_star?: readonly { label: string; value: string; delta?: string; from?: string }[];
  } | null;
  trust?: {
    cases?: readonly {
      ref: string;
      tab: string;
      title: string;
      ai?: string;
      signal?: string;
      risk?: string;
      status?: string;
    }[];
  } | null;
  institutions?: {
    schools?: readonly {
      reference?: string;
      name: string;
      teachers?: number;
      students?: number;
      stage?: string;
    }[];
  } | null;
  ops?: {
    totals?: { rooms?: number; participants?: number; processed?: number };
    readings?: {
      rtt_ms?: number;
      error_rate?: number;
      loss?: number;
      jobs_pending?: number;
      jobs_failed?: number;
      pg_active?: number;
      pg_max?: number;
      pg_query_ms?: number;
    };
  } | null;
}

const RISK_ORDER: Readonly<Record<string, number>> = { urgent: 0, high: 1, medium: 2, low: 3 };

function mapPriority(risk?: string): CommandHomeTrustItem['priority'] {
  const key = (risk ?? '').trim().toLowerCase();
  if (key === 'urgent' || key === 'critical') return 'urgent';
  if (key === 'high') return 'high';
  if (key === 'medium') return 'medium';
  return 'low';
}

function formatDelta(delta?: string, from?: string): string | undefined {
  const d = (delta ?? '').trim();
  const f = (from ?? '').trim();
  const prefixed = d && !d.startsWith('+') && !d.startsWith('-') ? `+${d}` : d;
  if (prefixed && f) return `${prefixed} · ${f}`;
  return prefixed || f || undefined;
}

export function commandHomeFromApi(src: CommandHomeSources): CommandHomeView {
  const northStar: CommandHomeNorthStar[] = (src.overview?.north_star ?? []).slice(0, 4).map((k) => ({
    label: k.label,
    value: k.value,
    delta: formatDelta(k.delta, k.from),
  }));

  const openCases = (src.trust?.cases ?? []).filter((c) => {
    const s = (c.status ?? 'open').trim().toLowerCase();
    return s !== 'resolved' && s !== 'closed' && s !== 'approved' && s !== 'dismissed';
  });
  const trustQueue: CommandHomeTrustItem[] = [...openCases]
    .sort((a, b) => (RISK_ORDER[mapPriority(a.risk)] ?? 3) - (RISK_ORDER[mapPriority(b.risk)] ?? 3))
    .slice(0, 4)
    .map((c) => ({
      id: c.ref,
      kind: c.tab || 'Trust',
      subject: c.title,
      ai: (c.ai || c.signal || '').trim(),
      priority: mapPriority(c.risk),
    }));

  const pipeline: CommandHomePipelineItem[] = (src.institutions?.schools ?? []).slice(0, 4).map((s) => ({
    school: s.name,
    teachersActive: Number(s.teachers ?? 0),
    learners: Number(s.students ?? 0),
    stage: s.stage || 'Onboarding',
  }));

  const ops: CommandHomeOpsItem[] = [];
  const r = src.ops?.readings;
  const t = src.ops?.totals;
  if (r) {
    if (typeof r.rtt_ms === 'number') {
      ops.push({ label: 'API latency', value: `${Math.round(r.rtt_ms)} ms p95`, ok: r.rtt_ms <= 250 });
    }
    if (typeof r.error_rate === 'number') {
      ops.push({ label: 'Error rate (24h)', value: `${r.error_rate.toFixed(2)}%`, ok: r.error_rate < 1 });
    }
    if (t && typeof t.rooms === 'number') {
      const participants = Number(t.participants ?? 0).toLocaleString('en-US');
      ops.push({
        label: 'Live rooms',
        value: `${t.rooms.toLocaleString('en-US')} active · ${participants} learners`,
        ok: Number(r.loss ?? 0) < 2,
      });
    }
    if (typeof r.jobs_pending === 'number') {
      const failed = Number(r.jobs_failed ?? 0);
      ops.push({
        label: 'Job queue',
        value: `${r.jobs_pending.toLocaleString('en-US')} pending · ${failed} failed`,
        ok: failed === 0,
      });
    }
    if (typeof r.pg_active === 'number' && typeof r.pg_max === 'number') {
      const ms = typeof r.pg_query_ms === 'number' ? ` (${r.pg_query_ms} ms avg)` : '';
      ops.push({
        label: 'Postgres connections',
        value: `${r.pg_active}/${r.pg_max} active${ms}`,
        ok: r.pg_active < r.pg_max,
      });
    }
  }

  return { northStar, trustQueue, pipeline, ops };
}
