import { networkDecision } from '@/features/command/logic/trust';

import { hubCsv, inRange, trustHubDesign } from './trust-hub-data';
import { TRUST_HUB_API } from './trust-hub-sample';

describe('Trust & Safety as the design draws it', () => {
  const { design, details, caseDetails, ranges } = trustHubDesign(TRUST_HUB_API, 'http://localhost:8188');

  it('fills the six tiles from the API’s figures and changes', () => {
    expect(design.hubStats.map((k) => [k.label, k.value, k.delta])).toEqual([
      ['Teacher Applications', '124', '24%'],
      ['Auto-Approved (Low Risk)', '86', '18%'],
      ['Needs Human Review', '28', '33%'],
      ['High Risk / Blocked', '10', '150%'],
      ['Subject Quality Flags', '17', '41%'],
      ['Minor-Safeguarding Alerts', '5', '67%'],
    ]);
    expect(design.hubStats[0]).toMatchObject({ caption: 'pending review', icon: 'people', tone: 'blue' });
    expect(design.hubStats[0].down).toBeFalsy();
    expect(design.hubStats[5]).toMatchObject({ down: true, caption: 'under investigation', icon: 'shield', tone: 'red' });
  });

  it('lists the applications in the API’s order with their photos and Kampala times', () => {
    expect(design.hubTeachers.map((a) => [a.n, a.id])).toEqual([
      [1, 'TCH-1'],
      [2, 'TCH-2'],
      [3, 'TCH-3'],
      [4, 'TCH-4'],
      [5, 'TCH-7'],
      [6, 'TA-000042'],
    ]);
    const agnes = design.hubTeachers[0];
    expect(agnes).toMatchObject({ appId: 'TCH-2026-004321', email: 'agnes.nakato@gmail.com', date: 'Oct 26, 2026', time: '14:32', avatar: 'http://localhost:8188/api/v1/site/assets/trust/agnes.jpg', safeguarding: 'clear' });
    expect(agnes.checks).toHaveLength(3);
    expect(agnes.results[1]).toEqual({ label: 'Academic Credentials', text: 'Verified with issuer', state: 'ok', view: true });
    expect(design.hubTeachers[5]).toMatchObject({ country: 'KE', avatar: undefined, risk: 'High', aiSummary: expect.stringContaining('a person checks') });
  });

  it('keeps each case on its tab, every tab listed, with the reason a closed one gave', () => {
    expect(design.hubTabs).toEqual(['Teacher Verification', 'Subject Quality', 'Copyright & IP', 'Minor Safeguarding', 'Reported Content', 'Appeals']);
    expect(design.hubCases['Subject Quality'].map((c) => [c.n, c.id, c.reported])).toEqual([
      [1, 'CQ-1042', 'Oct 26, 09:40'],
      [2, 'CQ-1041', 'Oct 25, 17:12'],
    ]);
    expect(design.hubCases['Minor Safeguarding']).toEqual([]);
    expect(design.hubCases.Appeals[0]).toMatchObject({ status: 'Resolved', note: 'Certificate confirmed' });
    expect(design.hubCases['Subject Quality'][0].note).toBeUndefined();
    expect(design.hubTabCounts).toEqual(TRUST_HUB_API.tabs);
  });

  it('keeps what the panel and the menu need about each application and case', () => {
    expect(details['TCH-4']).toEqual({
      at: '2026-10-26T08:52:00Z',
      maple: false,
      aiMinutes: 3,
      documents: [],
      assignedTo: 'Edwin Omario',
      trail: ['Note by Edwin Omario, Dec 8, 2026 12:00 PM: “Asked the police for the record”'],
    });
    expect(details['TA-000042']).toMatchObject({ maple: true, aiMinutes: null, documents: [{ title: 'National ID / Passport', file: 'passport.pdf', stored: true }] });
    expect(caseDetails['AP-0044'].trail).toEqual(['Resolved by Edwin Omario, Dec 8, 2026 01:00 PM: “Certificate confirmed”']);
    expect(caseDetails['NP-77']).toMatchObject({ at: '2026-10-25T10:30:00Z', postId: 77 });
    expect(caseDetails['CQ-1042'].postId).toBeNull();
  });

  it('knows a School Network post nobody reported from one waiting for approval', () => {
    const post = TRUST_HUB_API.cases.find((c) => c.post_id != null)!;
    const hub = (status: string) => trustHubDesign({ ...TRUST_HUB_API, cases: [{ ...post, status } as typeof post] }, '').caseDetails[post.ref];
    expect(hub('Open').waiting).toBe(true);
    expect(hub('Needs Review').waiting).toBe(false);
    expect(caseDetails['CQ-1042'].waiting).toBe(false);
  });

  it('offers the newest record’s month, the month before and the quarter before as the periods', () => {
    expect(ranges).toEqual(['Oct 1, 2026 – Oct 31, 2026', 'Sep 1, 2026 – Sep 30, 2026', 'Jul 1, 2026 – Sep 30, 2026']);
    const empty = trustHubDesign({ ...TRUST_HUB_API, applications: [], cases: [] }, '');
    expect(empty.ranges[0]).toBe('Dec 1, 2026 – Dec 31, 2026');
  });

  it('opens on a period that holds everything still waiting, so a new month does not empty the lists', () => {
    const waiting = TRUST_HUB_API.cases[0];
    const closed = { ...waiting, ref: 'CQ-1', status: 'Resolved' as const, reported_at: '2026-02-03T06:40:00Z' };
    const fresh = { ...waiting, ref: 'CQ-2', reported_at: '2027-01-01T06:40:00Z' };
    const hub = trustHubDesign({ ...TRUST_HUB_API, applications: [], cases: [waiting, closed, fresh] }, '');
    expect(hub.ranges).toEqual(['Oct 1, 2026 – Jan 31, 2027', 'Jan 1, 2027 – Jan 31, 2027', 'Dec 1, 2026 – Dec 31, 2026', 'Oct 1, 2026 – Dec 31, 2026']);
  });

  it('places a record in a period by its Kampala date', () => {
    expect(inRange('2026-10-26T11:32:00Z', ranges[0])).toBe(true);
    expect(inRange('2026-10-26T11:32:00Z', ranges[1])).toBe(false);
    expect(inRange('2026-09-30T22:00:00Z', ranges[0])).toBe(true);
    expect(inRange('2026-08-15T10:00:00Z', ranges[2])).toBe(true);
    expect(inRange(undefined, ranges[0])).toBe(true);
  });

  it('sends Hide Content and Dismiss Report on a School Network post through the network’s moderation', () => {
    expect(networkDecision('remove')).toBe('remove');
    expect(networkDecision('dismiss')).toBe('publish');
    expect(networkDecision('fix')).toBeNull();
    expect(networkDecision('escalate')).toBeNull();
  });

  it('saves the tab shown as CSV', () => {
    const teachers = hubCsv('Teacher Verification', design.hubTeachers.slice(0, 1), [], details).split('\n');
    expect(teachers[0]).toBe('Reference,Application ID,Applicant,Email,Country,Qualification,Subjects,AI risk,AI checks,Applied,Status,Assigned to');
    expect(teachers.slice(1).join('\n')).toBe('TCH-1,TCH-2026-004321,Agnes Nakato,agnes.nakato@gmail.com,UG,B.Ed (Hons),"Mathematics\nPhysics",Low,Identity Verification; Academic Credentials; Teaching Experience,"Oct 26, 2026 14:32",Pending,');
    const cases = hubCsv('Subject Quality', [], design.hubCases['Subject Quality'], details).split('\n');
    expect(cases[0]).toBe('Reference,Case,Owner,Country,Signal,AI risk,Reported,Status,Reason');
    expect(cases[1]).toBe('CQ-1042,S3 Chemistry: Organic Basics,Brian Ssali,UG,Quality score 61 • 4 broken videos,Medium,"Oct 26, 09:40",Needs Review,');
  });
});
