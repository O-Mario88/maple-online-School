import { eventFromLive, eventWhen } from './event';
import type { LivePage } from './types';

describe('the /event page reads its live event from the live class page', () => {
  it('writes the time as the design does, on Kampala’s clock', () => {
    // 07:00 UTC is 10:00 in Kampala.
    expect(eventWhen(Date.UTC(2026, 10, 7, 7, 0), 180)).toBe('Saturday 7 Nov · 10:00–13:00 EAT');
  });

  it('counts the seats left from the seat limit and the bookings', () => {
    const page = {
      title: { lead: 'UCE Biology', accent: 'revision bootcamp' },
      teacher: { name: 'Ms. Grace Atim' },
      startUTC: Date.UTC(2026, 10, 7, 7, 0),
      minutes: 180,
      booked: 112,
      capacity: 150,
      priceUGX: 35000,
      syllabus: [{ title: 'Genetics in 40 minutes' }, { title: 'Ecology essay questions' }],
    } as unknown as LivePage;
    expect(eventFromLive(page)).toEqual({
      title: 'UCE Biology revision bootcamp',
      teacher: 'Ms. Grace Atim',
      when: 'Saturday 7 Nov · 10:00–13:00 EAT',
      seats: 150,
      seatsLeft: 38,
      priceUGX: 35000,
      syllabus: ['Genetics in 40 minutes', 'Ecology essay questions'],
    });
    expect(eventFromLive({ ...page, capacity: undefined }).seatsLeft).toBe(0);
  });
});
