import type { ApiBooking } from './from-api';
import { teachingFrom } from './teaching';

const NOW = new Date('2026-12-21T09:00:00Z');
const booking = (extra: Partial<ApiBooking>): ApiBooking => ({
  id: 1, learner: 5, learner_name: 'Daniel O.', tutor: 2, tutor_name: 'Sarah N.', subject: 'Fractions clinic', starts_at: '2026-12-22T13:00:00Z',
  ends_at: '2026-12-22T14:00:00Z', minutes: 60, price_minor: 15000, currency: 'UGX', status: 'booked', kind: 'group', meeting_link: 'https://meet.google.com/abc', payer: 0, ...extra,
});

describe("a tutor's own sessions", () => {
  it('lists requests waiting for a time apart from what is booked', () => {
    const t = teachingFrom([booking({ id: 3, status: 'requested', kind: 'request', starts_at: null, ends_at: null }), booking({})], 2, NOW);
    expect(t.requests.map((r) => r.id)).toEqual([3]);
    expect(t.sessions).toHaveLength(1);
  });

  it("puts a group's learners in one session, soonest first, and leaves out what is over or theirs as a learner", () => {
    const t = teachingFrom(
      [
        booking({ id: 1 }),
        booking({ id: 2, learner: 6, learner_name: 'Mercy O.' }),
        booking({ id: 4, kind: 'slot', starts_at: '2026-12-21T08:50:00Z', ends_at: '2026-12-21T09:40:00Z', learner_name: 'Aisha K.' }),
        booking({ id: 5, starts_at: '2026-12-20T08:00:00Z', ends_at: '2026-12-20T09:00:00Z' }),
        booking({ id: 6, tutor: 9, learner: 2 }),
      ],
      2,
      NOW,
    );
    expect(t.sessions.map((s) => [s.id, s.learners, s.open])).toEqual([
      ['4', ['Aisha K.'], true],
      ['1', ['Daniel O.', 'Mercy O.'], false],
    ]);
  });

  it('opens the room 15 minutes before the start', () => {
    const at = (iso: string) => teachingFrom([booking({})], 2, new Date(iso)).sessions[0].open;
    expect(at('2026-12-22T12:44:00Z')).toBe(false);
    expect(at('2026-12-22T12:45:00Z')).toBe(true);
  });
});
