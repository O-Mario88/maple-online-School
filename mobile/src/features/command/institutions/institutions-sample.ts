/** An institutions page as the Go API answers it, for the tests: the seeded figures and a short pipeline. */
import { Maple } from '@/constants/maple';
import { Palette } from '@/constants/palette';

import type { InstitutionsApi } from './institutions-data';

export const INSTITUTIONS_API: InstitutionsApi = {
  as_of: '2026-12-09',
  quota: 1200,
  quota_used: 2,
  schools: [
    { reference: 'sc-1', name: 'Green Valley Academy', city: 'Kampala, Uganda', country_code: 'UG', teachers: 8, students: 420, stage: 'Active Tenant',
      plan: 'Pro Plan', renewal: '2027-01-01', owner: 'Alice K.', colour: Maple.successText, last_activity_at: '2026-11-26T11:00:00Z' },
    { reference: 'sc-10', name: 'Light of Hope School', city: 'Dar es Salaam, Tanzania', country_code: 'TZ', teachers: 1, students: 60, stage: 'Registered',
      plan: '', renewal: '', owner: '—', colour: Maple.navy, last_activity_at: '2026-11-21T11:00:00Z' },
    { reference: 'sc-9', name: 'Cornerstone Academy', city: 'Mombasa, Kenya', country_code: 'KE', teachers: 6, students: 320, stage: 'In Negotiation',
      plan: 'Pro Plan', renewal: '', owner: 'Grace M.', colour: Maple.error, last_activity_at: '2026-12-09T08:15:00Z' },
    { reference: 'tn-14', name: 'Green Valley School', city: '', country_code: 'UG', teachers: 4, students: 30, stage: 'Active Tenant',
      plan: '', renewal: '', owner: '—', colour: Palette.black, last_activity_at: '2026-12-09T05:00:00Z' },
  ],
  figures: { schools: 1262, active: 906, bottom_up: 246, enterprise: 59, onboarding: 63 },
  changes: { schools: 24, active: 22, bottom_up: 35, enterprise: 15, onboarding: 18 },
  growth: {
    months: ['2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'],
    total: [420, 610, 540, 780, 860, 1020, 1130, 1260, 1250, 1380],
    active: [220, 300, 280, 360, 440, 560, 610, 690, 760, 880],
    bottom_up: [60, 110, 120, 150, 200, 260, 280, 310, 330, 350],
    enterprise: [18, 22, 24, 28, 30, 34, 38, 40, 43, 46],
  },
  funnel: [
    { step: 'qualified', schools: 356 }, { step: 'contacted', schools: 242 }, { step: 'negotiation', schools: 128 },
    { step: 'signed', schools: 64 }, { step: 'onboarding', schools: 52 }, { step: 'active', schools: 46 },
  ],
  regions: [
    { code: 'UG', schools: 98, growth: 42 },
    { code: 'ZA', schools: 18, growth: 22 },
    { code: 'XX', schools: 20, growth: 19 },
  ],
};
