import { dayMonthYear, shortDayMonth, designClock, designWhen, dueInDays, dueLabel, isOverdue, longDate, monthDayYear, parseDay, parseDueDay, parsePastDay, shortDate, timeOfDay, typedDay, whenLabel } from './dates';

// 09:00 on Saturday 7 November 2026 in Kampala (06:00 UTC).
const NOW = new Date('2026-11-07T06:00:00Z');

describe('dates read the Ugandan way, in Kampala time', () => {
  it('puts the day before the month', () => {
    expect(shortDate('2026-11-10T14:00:00Z', NOW)).toBe('Tue 10 Nov');
    expect(longDate(NOW)).toBe('Saturday 7 November');
  });

  it('writes a date with its year, day first: 10 Dec 2026', () => {
    expect(dayMonthYear('2026-12-10T06:00:00Z')).toBe('10 Dec 2026');
    expect(dayMonthYear('2026-12-31T22:30:00Z')).toBe('1 Jan 2027');
    // The designed finance pages write the month first.
    expect(monthDayYear('2026-10-25')).toBe('Oct 25, 2026');
    expect(monthDayYear('2026-12-31T22:30:00Z')).toBe('Jan 1, 2027');
  });

  it('writes September as Sep, like every other month', () => {
    expect(shortDate('2026-09-15T09:00:00Z', NOW)).toBe('Tue 15 Sep');
  });

  it('adds the year only when it is another year', () => {
    expect(shortDate('2027-01-05T09:00:00Z', NOW)).toBe('Tue 5 Jan 2027');
  });

  it('uses the school day, not the UTC day, near midnight', () => {
    // 22:30 UTC on 10 Nov is 01:30 on 11 Nov in Kampala.
    expect(shortDate('2026-11-10T22:30:00Z', NOW)).toBe('Wed 11 Nov');
  });

  it('gives a day and a time together for classes and lessons', () => {
    expect(whenLabel('2026-11-08T15:00:00Z', NOW)).toBe('Sun 8 Nov, 18:00');
  });

  it('tells the time on a 24-hour clock', () => {
    expect(timeOfDay('2026-11-10T14:05:00Z')).toBe('17:05');
  });
});

describe('dueLabel', () => {
  it('says today and tomorrow in words', () => {
    expect(dueLabel('2026-11-07T14:00:00Z', NOW)).toBe('Due today, 17:00');
    expect(dueLabel('2026-11-08T14:00:00Z', NOW)).toBe('Due tomorrow, 17:00');
  });

  it('names the day further out, and says when work is late', () => {
    expect(dueLabel('2026-11-12T14:00:00Z', NOW)).toBe('Due Thu 12 Nov');
    expect(dueLabel('2026-11-05T14:00:00Z', NOW)).toBe('Overdue since Thu 5 Nov');
  });

  it('says nothing for open-ended work', () => {
    expect(dueLabel(null, NOW)).toBeNull();
  });
});

describe('isOverdue', () => {
  it('is true only once the due time has passed', () => {
    expect(isOverdue('2026-11-07T05:59:00Z', NOW)).toBe(true);
    expect(isOverdue('2026-11-07T06:01:00Z', NOW)).toBe(false);
    expect(isOverdue(null, NOW)).toBe(false);
  });
});

describe('a teacher choosing when work is due', () => {
  it('reads a typed day the Ugandan way, due at 17:00 school time', () => {
    expect(parseDueDay('10/11/2026', NOW)).toEqual({ iso: '2026-11-10T14:00:00.000Z' });
    expect(parseDueDay(' 1/12/2026 ', NOW)).toEqual({ iso: '2026-12-01T14:00:00.000Z' });
  });

  it('refuses days that do not exist, have passed, or are not written as DD/MM/YYYY', () => {
    expect(parseDueDay('31/11/2026', NOW)).toEqual({ error: 'That day doesn’t exist. Write it as DD/MM/YYYY.' });
    expect(parseDueDay('05/11/2026', NOW)).toEqual({ error: 'That day has passed. Choose today or later.' });
    expect(parseDueDay('next friday', NOW)).toEqual({ error: 'Write the day as DD/MM/YYYY, for example 14/11/2026.' });
  });

  it('accepts today, since work set in the morning can be due that afternoon', () => {
    expect(parseDueDay('07/11/2026', NOW)).toEqual({ iso: '2026-11-07T14:00:00.000Z' });
  });

  it('offers days counted from today, each at 17:00 school time', () => {
    expect(dueInDays(1, NOW)).toBe('2026-11-08T14:00:00.000Z');
    expect(dueInDays(7, NOW)).toBe('2026-11-14T14:00:00.000Z');
  });
});

describe('a bursar saying when money came in', () => {
  it('reads a typed day as DD/MM/YYYY, today or earlier', () => {
    expect(parsePastDay('05/11/2026', NOW)).toEqual({ day: '2026-11-05' });
    expect(parsePastDay('7/11/2026', NOW)).toEqual({ day: '2026-11-07' });
  });

  it('refuses a day that has not come yet, does not exist, or is not written as DD/MM/YYYY', () => {
    expect(parsePastDay('08/11/2026', NOW)).toEqual({ error: 'That day hasn’t come yet. Choose today or earlier.' });
    expect(parsePastDay('30/02/2026', NOW)).toEqual({ error: 'That day doesn’t exist. Write it as DD/MM/YYYY.' });
    expect(parsePastDay('yesterday', NOW)).toEqual({ error: 'Write the day as DD/MM/YYYY, for example 05/11/2026.' });
  });
});

describe('a plan’s days, past or future', () => {
  it('reads DD/MM/YYYY as YYYY-MM-DD, and writes it back', () => {
    expect(parseDay('15/01/2026')).toEqual({ day: '2026-01-15' });
    expect(parseDay('31/02/2026')).toEqual({ error: 'That day doesn’t exist. Write it as DD/MM/YYYY.' });
    expect(parseDay('Jan 15')).toEqual({ error: 'Write the day as DD/MM/YYYY, for example 15/01/2026.' });
    expect(typedDay('2026-01-15')).toBe('15/01/2026');
  });
});

describe('the designed pages’ activity times', () => {
  const now = new Date('2026-12-14T15:00:00Z'); // 18:00 in Kampala
  it('says Today with a 12-hour clock for today in Kampala', () => {
    expect(designWhen('2026-12-14T07:24:00Z', now)).toBe('Today, 10:24 AM');
    expect(designWhen('2026-12-14T12:15:00Z', now)).toBe('Today, 3:15 PM');
  });
  it('gives the date before today, month first', () => {
    expect(designWhen('2026-10-18T06:00:00Z', now)).toBe('Oct 18, 2026, 9:00 AM');
  });
  it('writes a time of day on the 12-hour clock in Kampala', () => {
    expect(designClock('2026-10-26T07:00:00Z')).toBe('10:00 AM');
    expect(designClock('2026-10-26T09:00:00Z')).toBe('12:00 PM');
    expect(designClock('2026-10-26T21:30:00Z')).toBe('12:30 AM');
  });
  it('counts the day in Kampala, not on the device', () => {
    expect(designWhen('2026-12-13T21:30:00Z', now)).toBe('Today, 12:30 AM');
  });
});

describe('shortDayMonth', () => {
  it('writes a due date as the day and month in Kampala, with the year when it is another year', () => {
    const now = new Date('2026-12-24T08:00:00Z');
    expect(shortDayMonth('2026-12-28T20:59:00Z', now)).toBe('28 Dec');
    expect(shortDayMonth('2026-12-31T22:30:00Z', now)).toBe('1 Jan 2027');
  });
});
