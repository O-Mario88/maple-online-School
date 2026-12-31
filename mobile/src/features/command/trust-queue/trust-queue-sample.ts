/**
 * The verification queue as the Go API answers it, for the adapter's and the page's tests: two screened applications
 * (Sarah's with the AI's full read, Grace's flagged), one decided, and one made on Maple.
 */
import type { components } from '@/lib/api/schema';

export type TrustQueueApi = components['schemas']['TrustQueuePage'];

const DOCS = (first: string) => [
  { title: 'National ID / Passport', file: `${first}_id.pdf`, stored: false, opened: false },
  { title: 'Academic Certificates', file: 'degree_certificate.pdf', stored: false, opened: false },
];

export const TRUST_QUEUE_API: TrustQueueApi = {
  as_of: '2026-12-09',
  applications: [
    {
      ref: 'APP-2026-00123',
      name: 'Sarah Namubiru',
      country: 'Uganda',
      flag: 'UG',
      subjects: 'Mathematics',
      level: 'Primary, Lower Sec',
      photo: '/api/v1/site/assets/trust/pp-sarah.png',
      checks: [
        { label: 'Identity Verified', state: 'ok' },
        { label: 'Documents Clear', state: 'ok' },
        { label: 'Qualifications Valid', state: 'ok' },
      ],
      score: 92,
      safeguarding: 'clear',
      status: 'ready',
      submitted_at: '2026-10-18T07:24:00Z',
      read: {
        confidence: 'High Confidence',
        rows: [{ label: 'Identity Verification', result: 'Verified', pct: 98 }],
        fit: [
          { label: 'Subject Expertise', value: 94 },
          { label: 'Teaching Experience', value: 90 },
        ],
      },
      documents: DOCS('sarah'),
      history: [],
      assigned_to: '',
      maple: null,
    },
    {
      ref: 'APP-2026-00121',
      name: 'Grace Achieng',
      country: 'Kenya',
      flag: 'KE',
      subjects: 'Sciences',
      level: 'Primary, Lower Sec',
      photo: null,
      checks: [
        { label: 'Identity Mismatch', state: 'fail' },
        { label: 'Additional Review', state: 'warn' },
      ],
      score: 76,
      safeguarding: 'alert',
      status: 'flagged',
      submitted_at: '2026-10-17T15:42:00Z',
      read: null,
      documents: DOCS('grace'),
      history: [
        { action: 'note', note: 'Asked the issuer to confirm the ID', override: false, by: 'Edwin Omario', at: '2026-12-08T09:00:00Z' },
        { action: 'assign', note: '', override: false, by: 'Edwin Omario', at: '2026-12-08T08:00:00Z' },
      ],
      assigned_to: 'Edwin Omario',
      maple: null,
    },
    {
      ref: 'APP-2026-00211',
      name: 'Brian Ssali',
      country: 'Uganda',
      flag: 'UG',
      subjects: 'English',
      level: 'Lower Sec',
      photo: null,
      checks: [],
      score: 70,
      safeguarding: 'clear',
      status: 'approved',
      submitted_at: '2026-10-01T10:02:00Z',
      read: null,
      documents: [],
      history: [{ action: 'approve', note: 'Checked in person', override: true, by: 'Edwin Omario', at: '2026-12-07T08:00:00Z' }],
      assigned_to: '',
      maple: null,
    },
    {
      ref: 'TA-000042',
      name: 'Joan Akello',
      country: 'KE',
      flag: 'KE',
      subjects: 'Biology, Chemistry',
      level: 'lower_secondary, a_level',
      photo: null,
      checks: [
        { label: 'Government ID not checked yet', state: 'warn' },
        { label: 'No academic certificate', state: 'fail' },
      ],
      score: 0,
      safeguarding: 'clear',
      status: 'review',
      submitted_at: '2026-12-08T06:30:00Z',
      read: null,
      documents: [{ title: 'National ID / Passport', file: 'passport.pdf', stored: true, opened: false }],
      history: [],
      assigned_to: '',
      maple: { user_id: 42, country: 'KE', subjects: ['Biology', 'Chemistry'], levels: ['lower_secondary', 'a_level'] },
    },
  ],
  figures: { total: 3, ready: 1, review: 1, flagged: 1 },
  changes: { total: 18 },
};
