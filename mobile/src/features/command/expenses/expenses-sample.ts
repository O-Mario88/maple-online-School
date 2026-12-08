/** Three of Maple's bills as GET /api/v1/command/expenses/ answers them, for the expenses tests. */
import type { ExpensesApi } from './expenses-data';

const at = (day: string) => `${day}T06:00:00Z`;

export const EXPENSES_API: ExpensesApi = {
  as_of: '2026-12-08',
  expenses: [
    {
      ref: 'EXP-2026-1843', recorded_on: '2026-12-07', description: 'Team offsite – venue', category: 'Admin & Operations', vendor: 'Speke Resort',
      cost_centre: 'People & Culture', amount_ugx: 12_500_000, due_on: '2026-12-01', receipt: true, status: 'pending', approvals_needed: 2, approvals: 1,
      steps: [
        { by: 'Grace Nankya', action: 'recorded', note: '', at: at('2026-12-07') },
        { by: 'Denis Okello', action: 'approved', note: '', at: at('2026-12-07') },
      ],
    },
    {
      ref: 'EXP-2026-1842', recorded_on: '2026-12-06', description: 'Cloud Hosting – Nov 2026', category: 'Cloud & Infra', vendor: 'Amazon Web Services',
      cost_centre: 'Technology', amount_ugx: 86_400_000, due_on: '2026-12-13', receipt: true, status: 'approved', approvals_needed: 2, approvals: 2,
      steps: [{ by: 'Grace Nankya', action: 'recorded', note: '', at: at('2026-12-06') }],
    },
    {
      ref: 'EXP-2026-1814', recorded_on: '2026-11-22', description: 'Office & Admin Expenses', category: 'Admin & Operations', vendor: 'City Supplies Ltd.',
      cost_centre: 'Operations', amount_ugx: 6_400_000, due_on: '2026-12-22', receipt: false, status: 'rejected', approvals_needed: 1, approvals: 0,
      steps: [
        { by: 'Grace Nankya', action: 'recorded', note: '', at: at('2026-11-22') },
        { by: 'Denis Okello', action: 'rejected', note: 'Duplicate invoice', at: at('2026-11-23') },
      ],
    },
  ],
  payable: { total: 98_900_000, overdue: 12_500_000, due_week: 86_400_000, due_month: 0 },
  year: { count: 2, spent: 98_900_000, paid: 0 },
  by_category: [
    { label: 'Cloud & Infra', amount_ugx: 86_400_000 },
    { label: 'Software & AI', amount_ugx: 0 },
    { label: 'Admin & Operations', amount_ugx: 12_500_000 },
  ],
  by_month: [
    { label: '2026-11', amount_ugx: 0 },
    { label: '2026-12', amount_ugx: 98_900_000 },
  ],
};
