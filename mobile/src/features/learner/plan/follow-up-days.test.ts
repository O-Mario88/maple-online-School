/** The days of a teacher's follow-up plan on the learner's Study Schedule. */
import { followUpDays } from './follow-up-days';
import { dayLabel, dayTotal, scheduleIcs, weeklyBreakdown } from './schedule';

const link = '/learn/assignments/activity/class-1/2';
const week = {
  week_start: '2027-03-01',
  days: [
    { date: '2027-03-03', kind: 'book' as const, title: 'Sharing by ratio', subject: 'Mathematics', link },
    { date: '2027-03-04', kind: 'task' as const, title: '', subject: 'Mathematics', link },
  ],
};

test('work is on the day it is due, and a check on the day it opens without its name', () => {
  expect(followUpDays(week)).toEqual([
    { day: 'Wed', start: '', end: '', subject: 'Mathematics', topic: 'Reading: Sharing by ratio', kind: 'due', link, opens: false },
    { day: 'Thu', start: '', end: '', subject: 'Mathematics', topic: 'Independent check', kind: 'due', link, opens: true },
  ]);
});

test('it is never counted as study time, and its day is not called a rest day', () => {
  const days = followUpDays(week);
  expect(dayTotal(days, 'Wed')).toBe(0);
  expect(weeklyBreakdown(days).total).toBe(0);
  expect(dayLabel(days, 'Wed')).toBe('1 due');
  expect(dayLabel(days, 'Fri')).toBeNull();
});

test('the exported calendar holds it as an all-day entry', () => {
  const ics = scheduleIcs(followUpDays(week), week.week_start);
  expect(ics).toContain('DTSTART;VALUE=DATE:20270303');
  expect(ics).toContain('SUMMARY:Mathematics: Reading: Sharing by ratio');
  expect(ics).not.toContain('T00');
});
