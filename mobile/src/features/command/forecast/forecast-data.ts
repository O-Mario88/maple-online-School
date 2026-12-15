/**
 * Maps Maple Command › Finance › Financial Forecasting & Treasury Planning API responses
 * (`GET /api/v1/command/forecast/`) onto the shape expected by `ForecastDesk` / `ForecastPhone`,
 * and builds CSV exports for the 12-month operating plan and cash flow forecast.
 */
import type { ForecastPlanning } from '@/features/command/finance/ForecastViews';
import type { LedgerBooks } from '@/features/command/finance/LedgerViews';
import { type ApiLedgerPage, ledgerBooks } from '@/features/command/ledger/ledger-data';
import { applyScenario, cashFlow, type Line, type LineKind, type Scenario, totals } from '@/features/command/logic/forecast';

export interface ApiForecastLine {
  name: string;
  kind: LineKind;
  values: number[];
}

export interface ApiForecastTreasury {
  opening: number;
  opening_label: string;
  collected_in_month: number;
  last_revenue: number;
  capex: number[];
  financing: number[];
  runway_target: number;
  reserve_months: number;
  liquidity_target: number;
  last_year: { revenue: number; expenses: number };
}

export interface ApiForecastCustomScenario {
  name: string;
  note: string;
  revenue: number;
  fixed: number;
}

export interface ApiForecastRun {
  id: string;
  scenario_key: 'base' | 'high' | 'low' | 'custom';
  scenario_name: string;
  revenue_factor: number;
  fixed_factor: number;
  collected_in_month: number;
  revenue: number;
  expenses: number;
  surplus: number;
  closing_cash: number;
  runway_months: number;
  by: string;
  at: string;
}

export interface ApiForecastPage {
  ledger: ApiLedgerPage;
  months: string[];
  plan: ApiForecastLine[];
  treasury: ApiForecastTreasury;
  custom_scenario: ApiForecastCustomScenario;
  last_run?: ApiForecastRun | null;
  runs: ApiForecastRun[];
  periods: string[];
}

export interface ForecastBooks {
  ledger: LedgerBooks;
  planning: ForecastPlanning;
  customScenario: Scenario;
  lastRunAt: string | null;
  periods: readonly string[];
}

export function forecastBooks(api: ApiForecastPage): ForecastBooks {
  const ledger = ledgerBooks(api.ledger);
  const plan: readonly Line[] = (api.plan ?? []).map((l) => ({
    name: l.name,
    kind: l.kind,
    values: l.values ?? [],
  }));
  const t = api.treasury;
  const planning: ForecastPlanning = {
    months: api.months ?? [],
    plan,
    treasury: {
      opening: t?.opening ?? 0,
      openingLabel: t?.opening_label ?? 'Opening Cash',
      collectedInMonth: t?.collected_in_month ?? 0.8,
      lastRevenue: t?.last_revenue ?? 0,
      capex: t?.capex ?? [],
      financing: t?.financing ?? [],
      runwayTarget: t?.runway_target ?? 12,
      reserveMonths: t?.reserve_months ?? 3,
      liquidityTarget: t?.liquidity_target ?? 1.5,
      lastYear: {
        revenue: t?.last_year?.revenue ?? 0,
        expenses: t?.last_year?.expenses ?? 0,
      },
    },
  };
  const customScenario: Scenario = {
    name: api.custom_scenario?.name ?? 'Custom',
    note: api.custom_scenario?.note ?? '+10% rev, −5% fixed',
    revenue: api.custom_scenario?.revenue ?? 1.1,
    fixed: api.custom_scenario?.fixed ?? 0.95,
  };
  const periods = api.periods?.length ? api.periods : ['Nov 2026 – Oct 2027'];
  return {
    ledger,
    planning,
    customScenario,
    lastRunAt: api.last_run?.at ?? null,
    periods,
  };
}

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function forecastPackCsv(planning: ForecastPlanning, scenario: Scenario, collected: number, period: string): string {
  const lines = applyScenario(planning.plan, scenario);
  const sum = totals(lines);
  const cash = cashFlow(sum.monthly, {
    opening: planning.treasury.opening,
    collectedInMonth: collected,
    lastRevenue: planning.treasury.lastRevenue,
    capex: planning.treasury.capex,
    financing: planning.treasury.financing,
  });
  const totalOf = (xs: readonly number[]) => xs.reduce((a, v) => a + v, 0);
  const rows: string[] = [
    ['Section', 'Scenario', 'Line', ...planning.months, 'Total'].map(csvCell).join(','),
  ];
  for (const l of lines) {
    rows.push([l.kind, scenario.name, l.name, ...l.values, totalOf(l.values)].map(csvCell).join(','));
  }
  rows.push(['Summary', scenario.name, 'Total Revenue', ...sum.monthly.revenue, sum.revenue].map(csvCell).join(','));
  rows.push(['Summary', scenario.name, 'Total Expenses', ...sum.monthly.expenses, sum.expenses].map(csvCell).join(','));
  rows.push(['Summary', scenario.name, 'Net Surplus', ...sum.monthly.surplus, sum.surplus].map(csvCell).join(','));
  rows.push(['Cash Flow', period, 'Cash Inflow', ...cash.inflow, totalOf(cash.inflow)].map(csvCell).join(','));
  rows.push(['Cash Flow', period, 'Cash Outflow', ...cash.outflow, totalOf(cash.outflow)].map(csvCell).join(','));
  rows.push(['Cash Flow', period, 'Closing Cash', ...cash.closing, cash.closing[cash.closing.length - 1] ?? planning.treasury.opening].map(csvCell).join(','));
  rows.push(['Assumptions', period, `Collected in month (${Math.round(collected * 100)}%)`, planning.treasury.opening].map(csvCell).join(','));
  return rows.join('\n');
}
