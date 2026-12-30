/**
 * Trust & Safety as the Go API answers it, for the adapter's and the page's tests: five applications the AI reviewed
 * (James's escalated with a note and an assignee, Fatima's blocked), one made on Maple, and cases on four tabs with a
 * School Network post on Reported Content.
 */
import type { components } from '@/lib/api/schema';

export type TrustHubApi = components['schemas']['TrustHubPage'];
type ApiApplication = TrustHubApi['applications'][number];

const RESULTS = [
  { label: 'Identity Verification', text: 'Match found (NIN/Passport)', state: 'ok', view: false },
  { label: 'Academic Credentials', text: 'Verified with issuer', state: 'ok', view: true },
  { label: 'Teaching Experience', text: 'Looks valid', state: 'ok', view: true },
  { label: 'Criminal Record Check', text: 'No record found', state: 'ok', view: true },
  { label: 'Sanctions & Watchlists', text: 'No match found', state: 'ok', view: false },
] as const;

function reviewed(n: number, name: string, over: Partial<ApiApplication>, changed: Readonly<Record<string, readonly [string, 'ok' | 'warn' | 'fail']>> = {}): ApiApplication {
  const results = RESULTS.map((r) => (changed[r.label] ? { ...r, text: changed[r.label][0], state: changed[r.label][1] } : { ...r }));
  return {
    ref: `TCH-${n}`,
    app_id: `TCH-2026-00${4320 + n}`,
    name,
    email: `${name.toLowerCase().replace(' ', '.')}@gmail.com`,
    flag: 'UG',
    city: 'Kampala, Uganda',
    qualification: 'B.Ed (Hons)',
    subjects: 'Mathematics\nPhysics',
    risk: 'Low',
    status: 'ready',
    applied_at: '2026-10-26T11:32:00Z',
    ai_minutes: 3,
    photo: null,
    checks: results.slice(0, 3).map((r) => ({ label: r.label, state: r.state })),
    results,
    summary: 'All checks passed. The documents, identity and references are consistent.',
    documents: [],
    history: [],
    assigned_to: '',
    maple: null,
    ...over,
  };
}

export const TRUST_HUB_API: TrustHubApi = {
  as_of: '2026-12-09',
  figures: { applications: 124, auto_approved: 86, needs_review: 28, high_risk: 10, quality_flags: 17, safeguarding: 5 },
  changes: { applications: 24, auto_approved: 18, needs_review: 33, high_risk: 150, quality_flags: 41, safeguarding: -67 },
  tabs: { 'Teacher Verification': 28, 'Subject Quality': 17, 'Copyright & IP': 9, 'Minor Safeguarding': 5, 'Reported Content': 7, Appeals: 4 },
  applications: [
    reviewed(1, 'Agnes Nakato', { photo: '/api/v1/site/assets/trust/agnes.jpg' }),
    reviewed(2, 'David Ochieng', { flag: 'KE', city: 'Nairobi, Kenya', risk: 'Medium', status: 'review', applied_at: '2026-10-26T10:18:00Z' }, { 'Teaching Experience': ['Dates overlap with another post', 'fail'] }),
    reviewed(3, 'Grace Nanyonga', { applied_at: '2026-10-26T09:44:00Z' }, { 'Academic Credentials': ['Issuer slow to reply', 'warn'] }),
    reviewed(
      4,
      'James Kato',
      {
        risk: 'High',
        status: 'escalated',
        applied_at: '2026-10-26T08:52:00Z',
        summary: 'Criminal record check returned a potential match that requires human verification.',
        assigned_to: 'Edwin Omario',
        history: [{ action: 'note', note: 'Asked the police for the record', override: false, by: 'Edwin Omario', at: '2026-12-08T09:00:00Z' }],
      },
      { 'Criminal Record Check': ['Flagged (requires review)', 'fail'] },
    ),
    reviewed(7, 'Fatima Issa', { flag: 'TZ', city: 'Dar es Salaam, Tanzania', risk: 'High', status: 'blocked', applied_at: '2026-10-25T15:33:00Z' }),
    {
      ref: 'TA-000042',
      app_id: 'TA-000042',
      name: 'Joan Akello',
      email: 'joan.akello@example.com',
      flag: 'KE',
      city: 'Nairobi',
      qualification: 'B.Sc Physics',
      subjects: 'Physics',
      risk: 'High',
      status: 'ready',
      applied_at: '2026-10-20T05:00:00Z',
      ai_minutes: null,
      photo: null,
      checks: [
        { label: 'National ID / Passport', state: 'ok' },
        { label: 'Teaching Certificate', state: 'fail' },
      ],
      results: [
        { label: 'National ID / Passport', text: 'Uploaded', state: 'ok', view: false },
        { label: 'Teaching Certificate', text: 'Not uploaded', state: 'fail', view: false },
      ],
      summary: 'Applications made on Maple aren’t reviewed by the AI yet: a person checks the documents.',
      documents: [{ title: 'National ID / Passport', file: 'passport.pdf', stored: true, opened: false }],
      history: [],
      assigned_to: '',
      maple: { user_id: 42, country: 'ke', subjects: ['physics'], levels: ['a_level'] },
    },
  ],
  cases: [
    { ref: 'CQ-1042', tab: 'Subject Quality', title: 'S3 Chemistry: Organic Basics', owner: 'Brian Ssali', flag: 'UG', signal: 'Quality score 61 • 4 broken videos', risk: 'Medium', reported_at: '2026-10-26T06:40:00Z', status: 'Needs Review', ai: 'Four lesson videos fail to load.', note: '', history: [], post_id: null },
    { ref: 'CQ-1041', tab: 'Subject Quality', title: 'P7 Mathematics Revision Pack', owner: 'Joy Atuhaire', flag: 'UG', signal: 'Outdated syllabus (2019)', risk: 'Low', reported_at: '2026-10-25T14:12:00Z', status: 'Open', ai: 'Follows the 2019 PLE syllabus.', note: '', history: [], post_id: null },
    { ref: 'IP-0311', tab: 'Copyright & IP', title: 'KCSE Biology Past Papers 2015–2023', owner: 'Collins Otieno', flag: 'KE', signal: '96% match: KNEC copyrighted papers', risk: 'High', reported_at: '2026-10-26T07:12:00Z', status: 'Under Investigation', ai: 'Exact copies of KNEC papers.', note: '', history: [], post_id: null },
    {
      ref: 'NP-77',
      tab: 'Reported Content',
      title: 'Question: “Who else marks on Sundays?”',
      owner: 'Peter Okot',
      flag: 'UG',
      signal: 'Reported 1×: spam links',
      risk: 'Medium',
      reported_at: '2026-10-25T10:30:00Z',
      status: 'Needs Review',
      ai: 'The AI hasn’t read this post: a person decides.',
      note: '',
      history: [],
      post_id: 77,
    },
    {
      ref: 'AP-0044',
      tab: 'Appeals',
      title: 'Appeal: rejected application',
      owner: 'Halima Juma',
      flag: 'TZ',
      signal: 'New certificate uploaded',
      risk: 'Low',
      reported_at: '2026-10-26T04:15:00Z',
      status: 'Resolved',
      ai: 'The new certificate verifies with the issuer.',
      note: 'Certificate confirmed',
      history: [{ action: 'resolve', note: 'Certificate confirmed', override: false, by: 'Edwin Omario', at: '2026-12-08T10:00:00Z' }],
      post_id: null,
    },
  ],
};
