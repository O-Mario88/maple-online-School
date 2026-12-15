/**
 * The Support & Escalations desk in the design's shape from the Go API's answer: the six tiles with their changes, the
 * tabs' counts, the categories in the design's colours with their shares, the SLA split, the range's daily volume under
 * the design's day labels, and the tickets with their times in Kampala and photos at the API's address; each ticket's
 * conversation, device and address as its panel shows them, saying so where they weren't kept; and the CSV the Export
 * button saves.
 */
import { Maple } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import { monthRanges } from '@/features/command/invoices/invoices-data';
import type { Conversation, SupportDash, TicketRow } from '@/features/command/views/SupportViews';
import type { KpiData } from '@/mock/command-center/shared';

import { change, count, kampalaDay, line, monthDay, time24 } from './security-data';
import type { SupportApi } from './support-sample';

type ApiTicket = SupportApi['tickets'][number];

const NOT_RECORDED = 'Not recorded';
/** The days the design labels on a month's chart; the last day of the month closes it. */
const MONTH_TICKS = [1, 5, 10, 15, 20, 25];

/** Each category's colour, as the design draws it; a category it doesn't name is drawn as Other. */
const CATEGORY_COLORS: Readonly<Record<string, string>> = {
  'Technical Issue': Maple.blue,
  'Account & Access': Maple.successText,
  'Billing & Payments': Maple.warning,
  'Content & Curriculum': Palette.pink400,
  'AI Copilot': Maple.blue,
  'Safety & Policy': Maple.blueHover,
  Other: Maple.muted,
};

const photo = (base: string, path: string | null) => (path ? `${base}${path}` : undefined);
/** "4h 12m". */
const duration = (minutes: number) => `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
const outOfFive = (tenths: number) => (tenths / 10).toFixed(1);

function tiles(api: SupportApi): readonly KpiData[] {
  const f = api.figures;
  const c = api.changes;
  return [
    { label: 'Total Tickets', value: count(f.total), ...change(c.total), caption: 'vs. previous month', icon: 'chat', tone: 'blue' },
    { label: 'Open', value: count(f.open), ...change(c.open), caption: 'need attention', icon: 'clock', tone: 'orange' },
    { label: 'Resolved', value: count(f.resolved), ...change(c.resolved), caption: 'this month', icon: 'check', tone: 'green' },
    { label: 'Escalated', value: count(f.escalated), ...change(c.escalated), caption: 'to L2 / L3', icon: 'alert', tone: 'red' },
    { label: 'Avg. Response Time', value: duration(f.response_minutes), ...change(c.response_minutes, true), caption: 'vs. last month', icon: 'timer', tone: 'purple' },
    { label: 'Satisfaction (CSAT)', value: `${outOfFive(f.csat_tenths)} / 5`, ...change(c.csat_tenths), caption: `from ${outOfFive(f.csat_before_tenths)}`, icon: 'star', tone: 'orange' },
  ];
}

function tabs(api: SupportApi): SupportDash['supportTabs'] {
  const f = api.figures;
  return [
    { label: 'All Tickets', count: f.total },
    { label: 'My Tickets', count: f.mine },
    { label: 'Open', count: f.open },
    { label: 'Escalated', count: f.escalated },
    { label: 'Unassigned', count: f.unassigned },
    { label: 'Awaiting Customer', count: f.awaiting },
    { label: 'Resolved', count: f.resolved },
  ];
}

function categories(api: SupportApi): SupportDash['categories'] {
  const total = api.categories.reduce((n, c) => n + c.count, 0);
  return api.categories.map((c) => ({
    label: c.label,
    count: c.count,
    pct: total > 0 ? Math.round((100 * c.count) / total) : 0,
    color: CATEGORY_COLORS[c.label] ?? Maple.muted,
  }));
}

const dayLabel = (day: string) => monthDay(`${day}T12:00:00Z`);

/** The chart's labels: within one month the design's ticks and the month's last day; across months each month's first day and the last. */
export function volumeLabels(days: readonly string[]): readonly string[] {
  if (days.length === 0) return [];
  const last = days[days.length - 1];
  const oneMonth = days[0].slice(0, 7) === last.slice(0, 7);
  const ticks = days.filter((d) => (oneMonth ? MONTH_TICKS.includes(Number(d.slice(8))) : d.endsWith('-01')));
  return [...ticks.filter((d) => d !== last), last].map(dayLabel);
}

function ticket(t: ApiTicket, base: string): TicketRow {
  return {
    n: t.n,
    id: t.ref,
    subject: t.subject,
    category: t.category,
    user: t.requester,
    email: t.email,
    avatar: photo(base, t.photo),
    tenant: t.tenant,
    priority: t.priority,
    status: t.status,
    createdLabel: `${monthDay(t.created_at)}, ${time24(t.created_at)}`,
    created: t.created_at,
    sla: `${t.sla_hours}h`,
    slaHours: t.sla_hours,
    assignee: t.assignee,
    assigneeAvatar: photo(base, t.assignee_photo),
    notes: t.notes.map((n) => n.body),
    description: t.description,
    room: t.room || undefined,
    level: t.level || undefined,
  };
}

export interface SupportPageDesign {
  security: SupportDash;
  ranges: readonly string[];
  conversation: (t: TicketRow) => Conversation;
  device: (t: TicketRow) => string;
  ip: (t: TicketRow) => string;
}

export function supportDesign(api: SupportApi, base: string): SupportPageDesign {
  const byRef = new Map(api.tickets.map((t) => [t.ref, t]));
  const lead = api.team.find((m) => m.l2_lead);
  return {
    security: {
      NOW: api.as_of,
      tickets: api.tickets.map((t) => ticket(t, base)),
      supportStats: tiles(api),
      supportTabs: tabs(api),
      volume: {
        labels: volumeLabels(api.days.map((d) => d.day)),
        created: api.days.map((d) => d.created),
        resolved: api.days.map((d) => d.resolved),
        escalated: api.days.map((d) => d.escalated),
      },
      categories: categories(api),
      sla: { within: api.figures.sla_within, breached: api.figures.sla_breached },
      supportAgent: api.me,
      escalator: api.me,
      l2Lead: lead?.name ?? '',
      assignees: api.team.map((m) => m.name),
    },
    ranges: monthRanges(kampalaDay(api.as_of)),
    conversation: (t) => {
      const kept = byRef.get(t.id);
      if (!kept || kept.messages.length === 0) return { count: kept?.earlier_messages ?? 0, lines: 'No messages kept.' };
      return { count: kept.earlier_messages + kept.messages.length, lines: kept.messages.map((m) => `${m.author}: ${m.body}`).join('\n') };
    },
    device: (t) => byRef.get(t.id)?.device || NOT_RECORDED,
    ip: (t) => {
      const kept = byRef.get(t.id);
      if (!kept?.ip) return NOT_RECORDED;
      return kept.ip_place ? `${kept.ip} (${kept.ip_place})` : kept.ip;
    },
  };
}

/** The tickets shown, with their state, as the Export button saves them. */
export function supportCsv(rows: readonly TicketRow[]): string {
  const head = ['#', 'Ticket', 'Subject', 'Category', 'User', 'Email', 'Tenant / School', 'Priority', 'Status', 'Created', 'SLA (hours)', 'Assignee', 'Level'];
  return [head, ...rows.map((t) => [t.n, t.id, t.subject, t.category, t.user, t.email, t.tenant, t.priority, t.status, t.createdLabel, t.slaHours, t.assignee ?? '', t.level ?? ''])].map(line).join('\n');
}
