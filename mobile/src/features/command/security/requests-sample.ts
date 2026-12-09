/**
 * The Data Requests register as the Go API answers it for October 2026, for the adapter's and the page's tests: the
 * figures with what was brought forward, the tenant filter, the scope descriptions, and three requests newest first:
 * a learner's export waiting on the guardian, a deletion approved with the payment history kept, and a rejected one
 * with no photo.
 */
import type { components } from '@/lib/api/schema';

export type RequestsApi = components['schemas']['PrivacyPage'];
type ApiRequest = RequestsApi['requests'][number];

const base: Omit<ApiRequest, 'n' | 'ref' | 'name' | 'email' | 'kind' | 'submitted_at' | 'status'> = {
  photo: '/media/design/faces/sarah.png',
  subject: 'Personal data (all)',
  reason: 'Account transfer',
  tenant: 'Green Valley Academy',
  due: '2026-11-02',
  minor: false,
  identity_verified: true,
  guardian_verified: false,
  scope: ['Personal Profile', 'Student Data', 'Learning Activity', 'Communications'],
  holds: [],
  retained: [],
  requested_by: 'Sarah Nankya (Parent)',
  flag: 'UG',
  country: 'Uganda',
  ip: '197.210.12.5 (Kampala, Uganda)',
  reference: 'support-8807',
  notes: '',
  note: '',
  link_expires: null,
  decided_at: null,
  decided_by: '',
  identity_verified_by: '',
  guardian_verified_by: '',
};

export const REQUESTS_API: RequestsApi = {
  as_of: '2026-10-26T12:12:00Z',
  from: '2026-10-01',
  to: '2026-10-31',
  figures: { total: 128, pending: 28, processing: 46, completed: 48, rejected: 6 },
  changes: { total: 32, pending: 12, processing: 21, completed: 60, rejected: -50 },
  tabs: { export: 45, deletion: 28, access: 22, correction: 18, other: 15 },
  tenants: ['Green Valley Academy', 'Bright Future School', 'Maple Platform'],
  scopes: [
    { item: 'Personal Profile', info: 'Basic account information' },
    { item: 'Payment History', info: 'Invoices, receipts and refunds' },
  ],
  requests: [
    {
      ...base,
      n: 1,
      ref: 'DRQ-20261026-001',
      name: 'Sarah Nankya',
      email: 'sarah.nankya@gmail.com',
      kind: 'Export',
      submitted_at: '2026-10-26T11:32:00Z',
      status: 'Pending',
      minor: true,
      notes: 'Needs verification of parent identity and relationship to student.',
    },
    {
      ...base,
      n: 2,
      ref: 'DRQ-20261026-002',
      name: 'Daniel Okello',
      email: 'daniel.okello@school.ug',
      kind: 'Deletion',
      submitted_at: '2026-10-26T10:18:00Z',
      status: 'Processing',
      scope: ['Personal Profile', 'Payment History'],
      holds: [{ item: 'Payment History', why: 'Financial records kept 7 years (tax law)' }],
      retained: ['Payment History'],
      decided_at: '2026-10-26T12:00:00Z',
      decided_by: 'Amina Kato',
    },
    {
      ...base,
      n: 11,
      ref: 'DRQ-20261024-011',
      name: 'Maria Lopez',
      email: 'maria.lopez@gmail.com',
      photo: null,
      kind: 'Deletion',
      submitted_at: '2026-10-24T15:45:00Z',
      status: 'Rejected',
      note: 'Could not confirm the account holder.',
      decided_at: '2026-10-25T09:00:00Z',
      decided_by: 'Amina Kato',
    },
  ],
};
