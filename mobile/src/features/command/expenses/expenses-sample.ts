/** Four of Maple's bills and the page's figures as GET /api/v1/command/expenses/ answers them, for the expenses tests. */
import { Maple } from '@/constants/maple';

import type { ExpensesApi } from './expenses-data';

const at = (day: string) => `${day}T06:00:00Z`;
const month = (label: string, millions: number, budget: number) => ({ label, amount_ugx: millions * 1_000_000, budget_ugx: budget * 1_000_000 });

export const EXPENSES_API: ExpensesApi = {
  as_of: '2026-12-08',
  expenses: [
    {
      ref: 'EXP-2026-1842', recorded_on: '2026-12-06', description: 'Cloud Hosting – Oct 2026', category: 'Cloud & Infra', vendor: 'Amazon Web Services',
      cost_centre: 'Technology', amount_ugx: 86_400_000, due_on: '2026-12-13', receipt: true, status: 'paid', approvals_needed: 2, approvals: 2,
      steps: [
        { by: 'Grace Nankya', action: 'recorded', note: '', at: at('2026-12-06') },
        { by: 'Denis Okello', action: 'approved', note: '', at: at('2026-12-06') },
        { by: 'Samuel Mugisha', action: 'approved', note: '', at: at('2026-12-06') },
        { by: 'Denis Okello', action: 'paid', note: '', at: at('2026-12-07') },
      ],
    },
    {
      ref: 'EXP-2026-1839', recorded_on: '2026-12-03', description: 'Live Classes – LiveKit (Oct)', category: 'Cloud & Infra', vendor: 'LiveKit Inc.',
      cost_centre: 'Technology', amount_ugx: 24_600_000, due_on: '2026-12-12', receipt: true, status: 'pending', approvals_needed: 2, approvals: 0,
      steps: [{ by: 'Grace Nankya', action: 'recorded', note: '', at: at('2026-12-03') }],
    },
    {
      ref: 'EXP-2026-1820', recorded_on: '2026-11-25', description: 'Software Subscriptions (Figma)', category: 'Software & AI', vendor: 'Figma Inc.',
      cost_centre: 'Design & Product', amount_ugx: 9_600_000, due_on: '2026-12-26', receipt: true, status: 'approved', approvals_needed: 1, approvals: 1,
      steps: [
        { by: 'Grace Nankya', action: 'recorded', note: '', at: at('2026-11-25') },
        { by: 'Denis Okello', action: 'approved', note: '', at: at('2026-11-26') },
      ],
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
  payable: { total: 324_600_000, overdue: 56_400_000, due_week: 96_000_000, due_month: 172_200_000 },
  year: { count: 1842, spent: 2_846_320_000, paid: 2_316_400_000, budget: 3_200_000_000, spent_last_year: 2_523_333_333 },
  by_category: [
    { label: 'Cloud & Infra', amount_ugx: 814_200_000 },
    { label: 'Software & AI', amount_ugx: 353_400_000 },
    { label: 'Salaries & Benefits', amount_ugx: 628_800_000 },
    { label: 'Marketing & Growth', amount_ugx: 278_400_000 },
    { label: 'Contractors & Services', amount_ugx: 244_800_000 },
    { label: 'Admin & Operations', amount_ugx: 214_200_000 },
    { label: 'Other', amount_ugx: 312_600_000 },
  ],
  by_month: [
    month('2026-01', 0, 0), month('2026-02', 0, 0), month('2026-03', 150, 190), month('2026-04', 165, 230), month('2026-05', 180, 240),
    month('2026-06', 185, 250), month('2026-07', 220, 275), month('2026-08', 230, 285), month('2026-09', 250, 295), month('2026-10', 270, 305),
    month('2026-11', 310, 320), month('2026-12', 330, 345),
  ],
  recurring: {
    monthly_ugx: 534_280_000,
    bills: [
      { name: 'AWS Cloud Hosting', amount_ugx: 86_400_000, badge: 'aws', colour: Maple.warning },
      { name: 'LiveKit (Live Classes)', amount_ugx: 24_600_000, badge: 'LK', colour: Maple.navy },
    ],
  },
  cost_centres: ['Technology', 'People & Culture', 'Finance'],
};
