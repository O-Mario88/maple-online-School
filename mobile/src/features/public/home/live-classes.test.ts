import { liveCards } from './live-classes';

const NOW = new Date('2026-12-01T09:00:00Z');
const at = (min: number) => new Date(NOW.getTime() + min * 60_000).toISOString();
const row = (id: number, startMin: number, endMin: number, extra: Record<string, unknown> = {}) => ({
  id,
  title: `Class ${id}`,
  subject: 'Mathematics',
  kind: 'class',
  host_name: 'Ms. Achieng',
  domain: null,
  starts_at: at(startMin),
  ends_at: at(endMin),
  board: '',
  level: '',
  class_photo_url: null,
  host_photo_url: null,
  learners: 0,
  ...extra,
});

describe('the homepage strip from the public open classes', () => {
  it('marks classes under way as live and the rest by when they start', () => {
    const cards = liveCards([row(1, -10, 50), row(2, 14, 74), row(3, 150, 210), row(4, 3 * 24 * 60, 3 * 24 * 60 + 60)], NOW);
    expect(cards.map((c) => [c.status, c.startsIn])).toEqual([
      ['live', ''],
      ['soon', '14 min'],
      ['soon', '2 h'],
      ['soon', '3 days'],
    ]);
  });

  it('shows what, the subject and kind, and who hosts it, with no invented photo, face or head count', () => {
    const [help] = liveCards([row(5, 30, 90, { kind: 'help', subject: 'General', title: 'Ask a Teacher', host_name: 'Multiple Teachers' })], NOW);
    expect(help).toEqual({
      id: 'open-5',
      subject: 'Ask a Teacher',
      board: 'General',
      level: 'Help session',
      teacher: 'Multiple Teachers',
      status: 'soon',
      startsIn: '30 min',
    });
  });

  it("shows the class's curriculum, level, pictures and learners when it has them", () => {
    const [card] = liveCards(
      [row(7, -5, 55, { board: 'IGCSE', level: 'Year 10', class_photo_url: '/api/v1/site/assets/home/a.jpg', host_photo_url: '/api/v1/site/assets/home/b.png', learners: 12 })],
      NOW,
      'http://api.test',
    );
    expect(card).toMatchObject({
      board: 'IGCSE',
      level: 'Year 10',
      photo: { uri: 'http://api.test/api/v1/site/assets/home/a.jpg' },
      face: { uri: 'http://api.test/api/v1/site/assets/home/b.png' },
      learners: 12,
    });
  });

  it('leaves out a class that has ended', () => {
    expect(liveCards([row(6, -120, -60)], NOW)).toEqual([]);
  });
});
