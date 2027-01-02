import { addDaysISO, type ApiTeacherCalendar, buildStartISO, calendarFromApi, monthOf } from './calendar-data';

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
      icon: '',
      live: { session: 9, title: 'Percentages', class_name: 'S3 Mathematics', learners: 3 },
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
      icon: 'smile',
      live: null,
    },
  ],
  classes: [{ id: 4, name: 'S3 Mathematics', learners: 3 }],
  upcoming: [
    {
      id: 'tutoring:5',
      title: 'Private Tutoring',
      subtitle: '(Adam K.)',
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
  it('names both years for a week that crosses New Year, and one year for any other', () => {
    expect(calendarFromApi({ ...sampleApi, week_start: '2026-12-28', events: [] }).weekRangeLabel).toBe('28 Dec, 2026 – 3 Jan, 2027');
    expect(calendarFromApi({ ...sampleApi, events: [] }).weekRangeLabel).toBe('26 Oct – 1 Nov, 2026');
  });

  it('names the month of the day chosen, so 1 January is not under December', () => {
    const week = calendarFromApi({ ...sampleApi, week_start: '2026-12-28', events: [] });
    expect(monthOf(week.days[3].iso)).toBe('December 2026');
    expect(monthOf(week.days[4].iso)).toBe('January 2027');
  });

  test('maps API week, events, settings, upcoming and recurring rules cleanly', () => {
    const d = calendarFromApi(sampleApi);
    expect(d.weekStartISO).toBe('2026-10-26');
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

  test('draws events and upcoming sessions the way the design writes them', () => {
    const d = calendarFromApi(sampleApi);
    // An event keeps its own icon; one saved without draws its category's.
    expect(d.events[0].icon).toBe('book');
    expect(d.events[1].icon).toBe('smile');
    // Times share AM/PM when both ends have the same one.
    expect(d.events[0].phoneTime).toBe('9:00 – 10:00 AM');
    expect(d.events[1].phoneTime).toBe('1:30 – 2:15 PM');
    expect(d.upcoming[0]).toMatchObject({ title: 'Private Tutoring – Adam K.', when: 'Thu, 29 Oct • 1:30 – 2:15 PM' });
  });

  test("draws an icon the app doesn't know as its category's", () => {
    const d = calendarFromApi({ ...sampleApi, events: [{ ...sampleApi.events[1], icon: 'sparkleUnicorn' }] });
    expect(d.events[0].icon).toBe('person');
  });

  test('names an upcoming session with what it is or who it is with', () => {
    const named = (title: string, subtitle: string) =>
      calendarFromApi({ ...sampleApi, upcoming: [{ ...sampleApi.upcoming[0], title, subtitle, starts_at: '2026-10-29T11:00:00+03:00', duration_minutes: 60 }] })
        .upcoming[0];
    expect(named('O-Level Mathematics', 'Class (School)').title).toBe('O-Level Mathematics Class');
    expect(named('Private Tutoring', '(Mary A.)').title).toBe('Private Tutoring – Mary A.');
    // A lesson's topic or a plain note isn't part of the session's name.
    expect(named('O-Level Mathematics', 'Quadratic Equations – Solving by Factorization').title).toBe('O-Level Mathematics');
    expect(named('Homework Help Session', '1-on-1 Tutoring').title).toBe('Homework Help Session');
    expect(named('Teacher Meeting', '')).toMatchObject({ title: 'Teacher Meeting', when: 'Thu, 29 Oct • 11:00 AM – 12:00 PM' });
  });

  test('knows the earliest slot still free to book in the week it shows', () => {
    // Thu 29 Oct 2026, 10:30 in Kampala.
    const now = new Date('2026-10-29T07:30:00Z');
    expect(calendarFromApi(sampleApi, now).earliestSlot).toEqual({ day: 3, hour: 10.5 });
    expect(calendarFromApi({ ...sampleApi, week_start: '2026-10-19' }, now).earliestSlot).toEqual({ day: 7, hour: 0 });
    expect(calendarFromApi({ ...sampleApi, week_start: '2026-11-02' }, now).earliestSlot).toBeUndefined();
  });

  test('builds Kampala RFC3339 timestamps and steps ISO dates without drift', () => {
    expect(addDaysISO('2026-10-26', 7)).toBe('2026-11-02');
    expect(buildStartISO('2026-10-26', 3, 13.5)).toBe('2026-10-29T13:30:00+03:00');
  });
});
