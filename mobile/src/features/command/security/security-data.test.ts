import { auditLine, rangeDays, ranAtLabel, securityCsv, securityDesign } from './security-data';
import { SECURITY_API } from './security-sample';

const BASE = 'http://api.test';

describe('the Security dashboard drawn from the API', () => {
  const { security, ranges } = securityDesign(SECURITY_API, BASE);

  it('fills the six tiles from the figures, each change as the design writes it', () => {
    const tile = (label: string) => security.dashStats.find((k) => k.label === label);
    expect(security.dashStats.map((k) => k.value)).toEqual(['1,248', '2', '28', '21', '412', '94%']);
    expect(tile('Privileged Admin Actions')).toMatchObject({ delta: '12%', caption: 'last 30 days', icon: 'key', tone: 'blue' });
    expect(tile('Failed Logins (24h)')).toMatchObject({ delta: '9%', down: true, good: true });
    expect(tile('Cross-Tenant Alerts')?.delta).toBeUndefined();
    expect(tile('Admin 2FA Coverage')).toMatchObject({ caption: '6 admins without 2FA', progress: 0.94 });
  });

  it('writes times in Kampala and gives photos their address', () => {
    expect(security.TODAY).toBe('2026-10-26');
    expect(security.alerts[0]).toMatchObject({ id: 'CTA-118', when: 'Oct 26, 13:40', status: 'Open', severity: 'Critical' });
    expect(security.events[0]).toMatchObject({ id: 'log_1', user: 'Mary N.', when: 'Oct 26, 2026 14:32', avatar: `${BASE}/api/v1/site/assets/security/pp-mary.png` });
    expect(security.requests[0]).toMatchObject({ name: 'Daniel Okello', type: 'Deletion', status: 'Processing', due: '2026-11-02', avatar: undefined });
    expect(security.tickets[0]).toMatchObject({ subject: 'Account locked', level: 'L2', status: 'Escalated' });
    expect(security.failedLogins.labels).toEqual(['00:00', '04:00', '08:00', '12:00', '16:00', '20:00', '']);
    expect(security.policies[1]).toEqual({ table: 'messages', enforced: true, crossTenantRows: 3 });
  });

  it('offers the month of the latest event and the periods before it', () => {
    expect(ranges[0]).toBe('Oct 1, 2026 – Oct 31, 2026');
    expect(rangeDays(ranges[0])).toEqual({ from: '2026-10-01', to: '2026-10-31' });
    expect(rangeDays('not a range')).toBeNull();
  });
});

describe('when the tenant audit last ran', () => {
  const asOf = '2026-10-26T11:32:00Z';
  it('reads the scheduled morning run as today', () => {
    expect(ranAtLabel({ at: '2026-10-26T03:00:00Z', scheduled: true, by: '' }, asOf, new Date('2026-12-09T08:00:00Z'))).toBe('Today, 06:00 (scheduled)');
  });
  it('reads an admin’s run as just now, then by its day', () => {
    const now = new Date('2026-12-09T08:00:00Z');
    expect(ranAtLabel({ at: '2026-12-09T07:59:30Z', scheduled: false, by: 'Amina Kato' }, asOf, now)).toBe('Just now (manual run)');
    expect(ranAtLabel({ at: '2026-12-09T06:15:00Z', scheduled: false, by: 'Amina Kato' }, asOf, now)).toBe('Today, 09:15 (manual run)');
    expect(ranAtLabel({ at: '2026-12-01T06:15:00Z', scheduled: false, by: 'Amina Kato' }, asOf, now)).toBe('Dec 1, 09:15 (manual run)');
    expect(ranAtLabel(null, asOf, now)).toBe('Never');
  });
});

describe('what the page says after an audit run', () => {
  it('names the failing tables and the alerts opened', () => {
    expect(auditLine({ failed: [{ table: 'messages', why: '3 rows visible to another tenant' }], opened: ['CTA-119'] })).toBe(
      '1 table failed: messages. Alert CTA-119 was opened.',
    );
    expect(auditLine({ failed: [{ table: 'messages', why: 'x' }, { table: 'payments', why: 'y' }], opened: [] })).toBe(
      '2 tables failed: messages, payments. Their alerts are already open.',
    );
    expect(auditLine({ failed: [], opened: [] })).toBe('All tenant tables passed.');
  });
});

describe('the security report', () => {
  it('lists the tiles, alerts, audit and feeds as rows', () => {
    const { security } = securityDesign(SECURITY_API, BASE);
    const csv = securityCsv(security, 'Today, 06:00 (scheduled)').split('\n');
    expect(csv[0]).toBe('Section,Reference,What,Where,When,Status');
    expect(csv).toContain('Figure,Privileged Admin Actions,"1,248",last 30 days,,');
    expect(csv).toContain('Alert,CTA-118,Query returned rows from another tenant,Bright Future → Hope International,"Oct 26, 13:40",Open');
    expect(csv).toContain('Tenant audit,messages,Enforced,3 leaked rows,"Today, 06:00 (scheduled)",Fail');
    expect(csv).toContain('Privileged action,log_1,Updated user role by Mary N.,,"Oct 26, 2026 14:32",Critical');
  });
});
