import { messagesDesign } from './messages-data';
import { MESSAGES_API } from './messages-sample';

const BASE = 'http://api.test';
const design = () => messagesDesign(MESSAGES_API, BASE, 'Amina Kato');

describe('the inbox in the design’s shape', () => {
  test('the tiles say the figures, their changes and the reach and open rate as the design writes them', () => {
    const tiles = design().comms.messageStats;
    expect(tiles.map((k) => [k.label, k.value, k.delta, k.caption])).toEqual([
      ['Total Messages', '12,842', '28%', 'vs. last month'],
      ['Active Conversations', '1,248', '18%', 'with recent activity'],
      ['Announcements Sent', '86', '42%', 'reach 42,560 users'],
      ['Broadcast Messages', '24', '33%', 'avg. open rate 78%'],
      ['Pending Responses', '187', '15%', 'require action'],
    ]);
  });

  test('the tabs carry the API’s counts and Archived has none', () => {
    expect(design().comms.threadTabs).toEqual([
      { label: 'All Messages', base: 1248 },
      { label: 'Unread', base: 24 },
      { label: 'Mentions', base: 18 },
      { label: 'Announcements', base: 86 },
      { label: 'Broadcasts', base: 24 },
      { label: 'Archived' },
    ]);
  });

  test('a conversation’s time is the clock today, Yesterday, or its day', () => {
    const [t1, t4, t6] = design().comms.threads;
    expect([t1.time, t4.time, t6.time]).toEqual(['10:24 AM', 'Yesterday', 'Oct 24']);
    expect(t1.messages.map((m) => m.time)).toEqual(['09:12 AM', '09:28 AM']);
    expect(t1.day).toBe('Oct 26, 2026');
    expect(t1.created).toBe('Created Oct 10, 2026 by Mary N.');
    expect(t6.created).toBeUndefined();
  });

  test('the signed-in admin is “You”, photos come from the API and a missing one is left out', () => {
    const [t1, t4, t6] = design().comms.threads;
    expect(t1.participants?.map((p) => [p.name, p.avatar])).toEqual([
      ['Amina Kato (You)', `${BASE}/media/design/comms/pp-mary.png`],
      ['Peter Mwangi', undefined],
    ]);
    expect(t4.avatar).toBe(`${BASE}/media/design/comms/pp-sarah.png`);
    expect(t6.avatar).toBeUndefined();
    expect([t6.icon, t6.tone, t6.verified, t4.icon]).toEqual(['headset', 'blue', true, undefined]);
  });

  test('messages keep their reactions in order and their file; the thread its files, links, tasks and meetings', () => {
    const [t1, t4] = design().comms.threads;
    const first = t1.messages[0];
    expect(first.id).toBe('101');
    expect(Object.entries(first.reactions)).toEqual([
      ['👍', ['a0', 'Amina Kato']],
      ['❤️', ['b0']],
    ]);
    expect(first.file).toEqual({ name: 'P5_Mathematics_Lesson_Plan.pdf', size: '2.4 MB' });
    expect(t1.messages[1].file).toBeUndefined();
    expect(t1.files).toEqual([{ name: 'P5_Mathematics_Lesson_Plan.pdf', meta: '2.4 MB · Oct 26, 2026', kind: 'pdf' }]);
    expect(t1.links).toEqual(['maple.school/live/p5-maths-review']);
    expect(t1.tasks).toEqual(['Review the P5 plan by Friday']);
    expect(t1.events).toEqual(['Live meeting with Green Valley Academy · Oct 27, 10:00 AM (45 min)']);
    expect([t1.muted, t4.muted, t4.unread]).toEqual([false, true, 1]);
  });

  test('the ranges are the inbox’s month, the one before and the last quarter', () => {
    expect(design().ranges).toEqual(['Oct 1, 2026 – Oct 31, 2026', 'Sep 1, 2026 – Sep 30, 2026', 'Jul 1, 2026 – Sep 30, 2026']);
  });
});
