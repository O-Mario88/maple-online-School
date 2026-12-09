import { queueCsv, trustQueueDesign } from './trust-queue-data';
import { TRUST_QUEUE_API } from './trust-queue-sample';

describe('the verification queue as the design draws it', () => {
  const { design, details } = trustQueueDesign(TRUST_QUEUE_API, 'http://localhost:8188');

  it('fills the tiles from the API’s figures, each with its share of the total', () => {
    expect(design.queueStats.map((k) => [k.label, k.value])).toEqual([
      ['Total Applications', '3'],
      ['Ready for Review', '1'],
      ['In Review', '1'],
      ['Flagged', '1'],
    ]);
    expect(design.queueStats[0]).toMatchObject({ delta: '18% from last month', icon: 'people', tone: 'blue', bars: 'blue' });
    expect(design.queueStats[0].down).toBeFalsy();
    expect(design.queueStats[1]).toMatchObject({ caption: '33% of total', tone: 'green', bars: 'green' });
    expect(design.queueStats[2]).toMatchObject({ caption: '33% of total', tone: 'orange' });
    expect(design.queueStats[3]).toMatchObject({ delta: '33% of total', tone: 'red', bars: 'red' });
  });

  it('shows a fall in applications as a fall', () => {
    const fell = trustQueueDesign({ ...TRUST_QUEUE_API, changes: { total: -6 } }, '').design;
    expect(fell.queueStats[0]).toMatchObject({ delta: '6% from last month', down: true });
  });

  it('lists the applications in the API’s order with their photos and Kampala times', () => {
    expect(design.queue.map((a) => [a.n, a.id])).toEqual([
      [1, 'APP-2026-00123'],
      [2, 'APP-2026-00121'],
      [3, 'APP-2026-00211'],
      [4, 'TA-000042'],
    ]);
    expect(design.queue[0]).toMatchObject({ name: 'Sarah Namubiru', avatar: 'http://localhost:8188/api/v1/site/assets/trust/pp-sarah.png', submitted: 'Oct 18, 2026', time: '10:24 AM', score: 92 });
    expect(design.queue[1]).toMatchObject({ avatar: undefined, submitted: 'Oct 17, 2026', time: '06:42 PM', safeguarding: 'alert', status: 'flagged' });
  });

  it('names an application made on Maple’s country and levels as the apply form does', () => {
    expect(design.queue[3]).toMatchObject({ country: 'Kenya', flag: 'KE', subjects: 'Biology, Chemistry', level: 'Lower Secondary (S1–S4), A-Level' });
    expect(details['TA-000042']).toMatchObject({ screened: false, read: null, documents: [{ title: 'National ID / Passport', file: 'passport.pdf', stored: true }] });
  });

  it('keeps the AI read Maple kept for the panel', () => {
    expect(design.summary).toMatchObject({ confidence: 'High Confidence', rows: [{ label: 'Identity Verification', result: 'Verified', pct: 98 }] });
    expect(design.summary.fit.map((f) => f.label)).toEqual(['Subject Expertise', 'Teaching Experience']);
    expect(details['APP-2026-00123']).toMatchObject({ screened: true, at: '2026-10-18T07:24:00Z', read: { confidence: 'High Confidence' } });
    expect(details['APP-2026-00123'].documents.map((d) => d.file)).toEqual(['sarah_id.pdf', 'degree_certificate.pdf']);
  });

  it('writes each application’s audit trail as sentences, newest first', () => {
    expect(details['APP-2026-00121'].assignedTo).toBe('Edwin Omario');
    expect(details['APP-2026-00121'].trail).toEqual(['Note by Edwin Omario, Dec 8, 2026 12:00 PM: “Asked the issuer to confirm the ID”', 'Assigned to Edwin Omario, Dec 8, 2026 11:00 AM']);
    expect(details['APP-2026-00211'].trail).toEqual(['Approved over open checks by Edwin Omario, Dec 7, 2026 11:00 AM: “Checked in person”']);
  });

  it('saves the queue as CSV', () => {
    const csv = queueCsv(design.queue.slice(0, 2), details).split('\n');
    expect(csv[0]).toBe('Reference,Applicant,Country,Subjects,Level,AI checks,Quality score,Safeguarding,Status,Submitted,Assigned to');
    expect(csv[1]).toBe('APP-2026-00123,Sarah Namubiru,Uganda,Mathematics,"Primary, Lower Sec",Identity Verified; Documents Clear; Qualifications Valid,92,Clear,Ready,"Oct 18, 2026 10:24 AM",');
    expect(csv[2]).toContain('Identity Mismatch (failed); Additional Review (to check),76,Alert,Flagged');
  });

  it('draws an empty page when the queue is empty', () => {
    const empty = trustQueueDesign({ ...TRUST_QUEUE_API, applications: [], figures: { total: 0, ready: 0, review: 0, flagged: 0 } }, '');
    expect(empty.design.queue).toEqual([]);
    expect(empty.design.queueStats[1].caption).toBe('0% of total');
    expect(empty.design.summary.rows).toEqual([]);
  });
});
