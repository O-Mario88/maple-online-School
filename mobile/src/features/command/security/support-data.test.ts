import { supportCsv, supportDesign, volumeLabels } from './support-data';
import { SUPPORT_API } from './support-sample';

const BASE = 'http://api.test';

describe('the Support & Escalations desk drawn from the API', () => {
  const page = supportDesign(SUPPORT_API, BASE);
  const s = page.security;

  it('fills the six tiles as the design writes them', () => {
    expect(s.supportStats.map((k) => k.value)).toEqual(['342', '48', '256', '21', '4h 12m', '4.7 / 5']);
    expect(s.supportStats[4]).toMatchObject({ label: 'Avg. Response Time', delta: '38%', down: true, good: true, caption: 'vs. last month', icon: 'timer', tone: 'purple' });
    expect(s.supportStats[5]).toMatchObject({ label: 'Satisfaction (CSAT)', delta: '12%', caption: 'from 4.2' });
  });

  it('counts the tabs, categories and SLA from the API', () => {
    expect(s.supportTabs).toEqual([
      { label: 'All Tickets', count: 342 },
      { label: 'My Tickets', count: 12 },
      { label: 'Open', count: 48 },
      { label: 'Escalated', count: 21 },
      { label: 'Unassigned', count: 14 },
      { label: 'Awaiting Customer', count: 32 },
      { label: 'Resolved', count: 256 },
    ]);
    expect(s.categories.map((c) => [c.label, c.pct, c.count])).toEqual([
      ['Technical Issue', 32, 109],
      ['Account & Access', 20, 68],
      ['Billing & Payments', 14, 48],
      ['Content & Curriculum', 12, 41],
      ['AI Copilot', 10, 34],
      ['Safety & Policy', 7, 25],
      ['Other', 5, 17],
    ]);
    expect(s.sla).toEqual({ within: 305, breached: 37 });
  });

  it('draws the month’s volume under the design’s day labels', () => {
    expect(s.volume.labels).toEqual(['Oct 1', 'Oct 5', 'Oct 10', 'Oct 15', 'Oct 20', 'Oct 25', 'Oct 31']);
    expect(s.volume.created).toHaveLength(31);
    expect(volumeLabels(['2026-07-01', '2026-07-02', '2026-08-01', '2026-09-30'])).toEqual(['Jul 1', 'Aug 1', 'Sep 30']);
  });

  it('draws each ticket with its Kampala time, photos and notes, and the team from the API', () => {
    expect(s.tickets[0]).toMatchObject({
      n: 1,
      id: 'TK-20261026-001',
      user: 'Agnes Nakato',
      createdLabel: 'Oct 26, 14:32',
      created: '2026-10-26T11:32:00Z',
      sla: '2h',
      avatar: `${BASE}/api/v1/site/assets/security/agnes.png`,
      assigneeAvatar: `${BASE}/api/v1/site/assets/security/tutor-d.png`,
      notes: ['Checked LiveKit logs: token expired before join.', 'Asked the learner to refresh; still failing.'],
      room: 'Mathematics - P5 (room_8f2a1)',
    });
    expect(s.tickets[1].level).toBe('L2');
    expect(s.tickets[2]).toMatchObject({ avatar: undefined, assigneeAvatar: undefined, room: undefined, level: undefined });
    expect(s).toMatchObject({ NOW: '2026-10-26T12:12:00Z', supportAgent: 'Amina Kato', escalator: 'Amina Kato', l2Lead: 'Daniel K.', assignees: ['Alex R.', 'Daniel K.', 'Ruth N.'] });
  });

  it('keeps each ticket’s conversation, device and address, or says they weren’t kept', () => {
    const [open, , resolved] = s.tickets;
    expect(page.conversation(open)).toEqual({ count: 4, lines: 'Agnes Nakato: Student is unable to join the scheduled live class. Receiving an error message.\nAlex R.: Thanks — we’re looking into it now. Could you try again in 5 minutes?' });
    expect(page.device(open)).toBe('Chrome 118.0 (Mac OS)');
    expect(page.ip(open)).toBe('197.210.12.5 (Kampala, Uganda)');
    expect(page.conversation(resolved)).toEqual({ count: 0, lines: 'No messages kept.' });
    expect(page.device(resolved)).toBe('Not recorded');
    expect(page.ip(resolved)).toBe('Not recorded');
  });
});

describe('the exported tickets', () => {
  it('list the tickets shown with their state', () => {
    const csv = supportCsv(supportDesign(SUPPORT_API, BASE).security.tickets.slice(0, 1)).split('\n');
    expect(csv[0]).toBe('#,Ticket,Subject,Category,User,Email,Tenant / School,Priority,Status,Created,SLA (hours),Assignee,Level');
    expect(csv[1]).toBe('1,TK-20261026-001,Cannot join live class,Technical Issue,Agnes Nakato,agnes.nakato@gmail.com,Green Valley Academy,High,Open,"Oct 26, 14:32",2,Alex R.,');
  });
});
