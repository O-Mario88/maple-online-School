import { addDaysISO, type ApiTeacherCalendar, buildStartISO, calendarFromApi } from './calendar-data';

const sampleApi: ApiTeacherCalendar = {
  week_start: '2026-10-26',
  today: '2026-10-29',
  settings: {
    available_now: true,
    timezone: 'Africa/Kampala (EAT)',
    session_minutes: 15,
    daily_hours: '8:00 AM – 8:00 PM',
    buffer_minutes: 5,
  },
  events: [
    {
      id: 'cal:1',
      event_id: 1,
      source: 'calendar',
      editable: true,
      title: 'O-Level Mathematics',
      subtitle: 'Class (School)',
      category: 'school',
      starts_at: '2026-10-26T09:00:00+03:00',
      duration_minutes: 60,
      weekly: true,
      meeting_link: 'https://maple.school/classroom/olevel-maths-s3',
    },
    {
      id: 'tutoring:5',
      event_id: null,
      source: 'tutoring',
      editable: false,
      title: 'Private Tutoring',
      subtitle: '1-on-1 Tutoring',
      category: 'tutoring',
      starts_at: '2026-10-29T13:30:00+03:00',
      duration_minutes: 45,
      weekly: false,
      meeting_link: 'https://maple.school/live/sarah-tutoring',
    },
  ],
  upcoming: [
    {
      id: 'tutoring:5',
      title: 'Private Tutoring',
      category: 'tutoring',
      starts_at: '2026-10-29T13:30:00+03:00',
      duration_minutes: 45,
      meeting_link: 'https://maple.school/live/sarah-tutoring',
    },
  ],
  meeting_links: [
    { id: 'tutor-room', label: '1-on-1 Tutoring Room', url: 'https://maple.school/live/sarah-tutoring', active: true },
  ],
  recurring_rules: [
    { id: 1, title: 'O-Level Mathematics', schedule: 'Mon · 9:00 AM – 10:00 AM', category: 'school', day_of_week: 0, duration_minutes: 60 },
  ],
};

describe('teacher calendar data mappers', () => {
  test('maps API week, events, settings, upcoming and recurring rules cleanly', () => {
    const d = calendarFromApi(sampleApi);
    expect(d.weekStartISO).toBe('2026-10-26');
    expect(d.monthLabel).toBe('October 2026');
    expect(d.days).toHaveLength(7);
    expect(d.days[3].today).toBe(true);
    expect(d.days[3].short).toBe('Thu');
    expect(d.events).toHaveLength(2);
    expect(d.events[0].day).toBe(0);
    expect(d.events[0].start).toBe(9);
    expect(d.events[0].editable).toBe(true);
    expect(d.events[1].day).toBe(3);
    expect(d.events[1].start).toBe(13.5);
    expect(d.events[1].duration).toBe(0.75);
    expect(d.events[1].editable).toBe(false);
    expect(d.upcoming[0].when).toContain('Thu, 29 Oct');
    expect(d.recurringRules).toHaveLength(1);
  });

  test('builds Kampala RFC3339 timestamps and steps ISO dates without drift', () => {
    expect(addDaysISO('2026-10-26', 7)).toBe('2026-11-02');
    expect(buildStartISO('2026-10-26', 3, 13.5)).toBe('2026-10-29T13:30:00+03:00');
  });
});
