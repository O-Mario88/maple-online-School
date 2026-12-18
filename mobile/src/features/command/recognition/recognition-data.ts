/**
 * Maps GET /api/v1/command/revenue-recognition/ onto the approved RecognitionViews shape and builds CSV exports.
 */
import type { Kpi } from '@/features/command/kit/CmdParts';
import { changeOn } from '@/features/command/logic/ledger';
import { cancelItem, type Method, recognise } from '@/features/command/logic/recognition';
import type { RecRow } from '@/mock/command-center/pf-revenue';

import { ugx } from '../finance/FinKit';
import type { RecognitionBooks, RecognitionRules, RecLine } from '../finance/RecognitionViews';

export interface ApiRecognitionItem {
  id: string;
  customer: string;
  ref: string;
  type: RecRow['type'];
  total: number;
  cash: number;
  method: Method;
  start: string;
  periods: number;
  delivered?: boolean;
  cancelled?: string;
  photo_url?: string;
}

export interface ApiRecognitionPage {
  today: string;
  items: ApiRecognitionItem[];
  rules: RecognitionRules;
  totals: {
    cash: number;
    earned: number;
    deferred: number;
    month: number;
    adjustments: number;
    records: number;
  };
  position: {
    opening: number;
    prepayments: number;
    recognized: number;
    cancellations: number;
  };
  trend: {
    labels: string[];
    cash: number[];
    earned: number[];
    deferred: number[];
  };
  upcoming: { date: string; amount: number }[];
  /** Last year's cash and earned revenue to the same day. */
  last_year: { cash: number; earned: number };
}

const DEFAULT_POLICY: readonly { bold: string; text: string }[] = [
  { bold: 'Subscriptions:', text: ' Straight-line over contract period' },
  { bold: 'Subject Access:', text: ' Over the subject duration / access period' },
  { bold: 'Marketplace Commissions:', text: ' At service delivery (completion)' },
  { bold: 'Discounts:', text: ' Reduce recognized revenue proportionally' },
  { bold: 'Cancellations & Refunds:', text: ' Reverse unearned revenue' },
];

export function recognitionBooks(data: ApiRecognitionPage, apiBase: string): RecognitionBooks {
  const base = apiBase.replace(/\/$/, '');
  const recItems: RecLine[] = data.items.map((it) => ({
    id: it.id,
    customer: it.customer,
    ref: it.ref,
    type: it.type,
    total: it.total,
    cash: it.cash,
    method: it.method,
    start: it.start,
    periods: it.periods,
    ...(it.delivered ? { delivered: true } : {}),
    ...(it.cancelled ? { cancelled: it.cancelled } : {}),
    ...(it.photo_url ? { avatar: `${base}${it.photo_url}` } : {}),
  }));

  const t = data.totals;
  const recStats: readonly Kpi[] = [
    { label: 'Cash Received (YTD)', value: ugx(t.cash), ...changeOn(t.cash, data.last_year.cash), icon: 'wallet', tone: 'blue' },
    { label: 'Revenue Earned (YTD)', value: ugx(t.earned), ...changeOn(t.earned, data.last_year.earned), icon: 'layers', tone: 'green' },
    { label: 'Deferred Revenue (Unearned)', value: ugx(t.deferred), icon: 'clock', tone: 'orange', valueTone: 'orange' },
    { label: 'Recognition This Month', value: ugx(t.month), icon: 'chart', tone: 'purple' },
    { label: 'Adjustments & Refunds', value: ugx(t.adjustments), icon: 'ticket', tone: 'red', valueTone: 'red' },
  ];

  const policy: readonly { bold: string; text: string }[] = [
    { bold: 'Subscriptions:', text: ` ${data.rules.subscriptions}` },
    { bold: 'Subject Access:', text: ` ${data.rules.courses}` },
    { bold: 'Marketplace Commissions:', text: ` ${data.rules.commissions}` },
    DEFAULT_POLICY[3],
    DEFAULT_POLICY[4],
  ];

  return {
    TODAY: data.today,
    recItems,
    recStats,
    recTotals: t,
    position: data.position,
    recTrend: data.trend,
    upcoming: data.upcoming,
    policy,
    rules: data.rules,
  };
}

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function recognitionCsv(rows: readonly RecLine[], today: string): string {
  const head = 'ID,Customer,Reference,Type,Total (UGX),Cash (UGX),Method,Earned (UGX),Deferred (UGX),Status';
  const lines = rows.map((r) => {
    if (r.cancelled) {
      const c = cancelItem(r, r.cancelled);
      return [r.id, r.customer, r.ref, r.type, r.total, r.cash, r.method, c.earned, 0, 'Cancelled'].map(csvCell).join(',');
    }
    const x = recognise(r, today);
    return [r.id, r.customer, r.ref, r.type, r.total, r.cash, r.method, x.recognized, x.deferred, x.status].map(csvCell).join(',');
  });
  return [head, ...lines].join('\n');
}
