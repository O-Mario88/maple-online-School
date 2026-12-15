import { auditCsv, auditDesign, integrityLine } from './audit-data';
import { AUDIT_API } from './audit-sample';

const BASE = 'http://api.test';

describe('the Audit Logs page drawn from the API', () => {
  const page = auditDesign(AUDIT_API, BASE);

  it('fills the five tiles from the figures, each change as the design writes it', () => {
    expect(page.security.auditStats.map((k) => k.value)).toEqual(['24,832', '32', '1,248', '8,642', '12,310']);
    expect(page.security.auditStats[0]).toMatchObject({ label: 'Total Events', delta: '18%', caption: 'vs. previous month', icon: 'doc', tone: 'blue' });
    expect(page.security.auditStats[4]).toMatchObject({ label: 'Authentication Events', delta: '16%', down: true, caption: 'logins, 2FA, SSO' });
  });

  it('draws the events newest first with Kampala times, photos and their place in the chain', () => {
    expect(page.events.map((e) => e.id)).toEqual(['log_1', 'log_2', 'log_7']);
    expect(page.events[0]).toMatchObject({ n: 1, when: 'Oct 26, 2026 14:32', user: 'Mary N.', type: 'User Management', avatar: `${BASE}/api/v1/site/assets/security/pp-mary.png`, hash: '7a1c09e2', prevHash: '5b33d0f1' });
    expect(page.events[2].avatar).toBeUndefined();
    expect(page.security.events).toBe(page.events);
    expect(page.security.auditUsers).toEqual(['Mary N.', 'System', 'David O.', 'James K.']);
    expect(page.ranges[0]).toBe('Oct 1, 2026 – Oct 31, 2026');
  });

  it('keeps an event’s fuller record as the design writes it, and its browser', () => {
    expect(page.records.get('log_1')).toEqual({
      time: 'Oct 26, 2026, 14:32:18 (UTC+3)',
      ipPlace: 'Kampala, Uganda',
      change: { field: 'Role', before: 'Teacher', after: 'School Admin' },
      reference: 'log_20261026_143218_8f2a7c',
      agent: 'Chrome 118.0 (Mac OS)',
      details: 'Updated user role and permissions for John Doe.',
      timeline: [{ time: '14:32:18', text: 'Role updated to School Admin', by: 'Mary N. (Global Admin)' }],
      related: [{ when: 'Oct 26, 2026, 14:20', text: 'User profile viewed', who: 'ma•••@maple.com' }],
    });
    expect(page.records.get('log_2')).toBeUndefined();
    expect(page.agents.get('log_7')).toBe('Not recorded');
  });
});

describe('what the integrity check says', () => {
  it('reports a whole chain with its last fingerprint, or where it breaks', () => {
    expect(integrityLine({ ok: true, count: 301, last_hash: '9c0d11aa', broken_at: '' })).toEqual({
      banner: 'Chain verified: 301 records, last hash 9c0d11aa.',
      toast: 'Integrity check passed. No record has been changed or removed.',
    });
    expect(integrityLine({ ok: false, count: 301, last_hash: '9c0d11aa', broken_at: 'log_17' })).toEqual({
      banner: 'Chain broken at log_17. Records from there on cannot be trusted.',
      toast: 'Tampering detected at log_17.',
    });
  });
});

describe('the exported log', () => {
  it('is masked whatever the page shows, and marked with who exported it and why', () => {
    const unmasked = [{ ...auditDesign(AUDIT_API, BASE).events[0], email: 'mary.n@maple.com', ip: '197.210.12.5', resource: 'john.doe@greenvalley.ac.ug' }];
    const csv = auditCsv(unmasked, { by: 'Grace Admin', at: new Date('2026-12-09T08:00:00Z'), reason: 'Quarterly access review' }).split('\n');
    expect(csv[0]).toBe('Exported by Grace Admin,"Dec 9, 2026 11:00",Quarterly access review,Masked');
    expect(csv[1]).toBe('#,Date & Time,User,Email,Role,Tenant,Event Type,Action,Resource,IP Address,Severity,Record hash');
    expect(csv[2]).toBe('1,"Oct 26, 2026 14:32",Mary N.,ma•••@maple.com,Global Admin,-,User Management,Updated user role,jo•••@greenvalley.ac.ug,197.210.•.•,Critical,7a1c09e2');
  });
});
