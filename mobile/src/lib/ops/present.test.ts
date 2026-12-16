import { suggestionView, tierView, whyLine, worstPerLearner } from './present';

const drivers = {
  assessment: { evidence: true, points: 12, recent_avg: 35, recent_count: 2, baseline_avg: null, school_median: 60 },
  attendance: { evidence: true, points: 30, days: 10, absent: 10, late: 0 },
  submissions: { evidence: true, points: 20, due: 1, missing: 1, late: 0 },
  topics: { evidence: true, points: 6.7, failing_streak: 2 },
};

describe('how risk reads on a dashboard', () => {
  it('names each tier in plain words with a matching badge', () => {
    expect(tierView('low')).toEqual({ label: 'On track', tone: 'good' });
    expect(tierView('watch')).toEqual({ label: 'Keep an eye on', tone: 'info' });
    expect(tierView('high')).toEqual({ label: 'Needs support', tone: 'warning' });
    expect(tierView('critical')).toEqual({ label: 'Needs support now', tone: 'danger' });
  });

  it('says why in one line, from the drivers that added points only', () => {
    expect(whyLine(drivers)).toBe('Absent 10 of 10 days · 1 of 1 pieces of work missing · Marks averaging 35% · 2 topic tests failed in a row');
    expect(whyLine({ ...drivers, attendance: { ...drivers.attendance, points: 0 }, topics: { ...drivers.topics, points: 0 } })).toBe(
      '1 of 1 pieces of work missing · Marks averaging 35%',
    );
    expect(whyLine({})).toBe('');
  });
});

describe('how a suggestion reads', () => {
  it('a remedial set: the topic, the reason and the library items', () => {
    expect(
      suggestionView('remedial_set', {
        topic: 'Fractions',
        reason: 'Averaging 35% on Fractions over 2 marked tests.',
        items: [{ id: 'a', title: 'Fractions practice set', type: 'worksheet' }],
      }),
    ).toEqual({ title: 'Remedial set: Fractions', detail: 'Averaging 35% on Fractions over 2 marked tests.', lines: ['Fractions practice set'], choices: [] });
  });

  it('an intervention: what is happening and what to do', () => {
    expect(suggestionView('intervention', { reason: 'attendance', detail: 'Absent 10 and late 0 of 10 school days.', action: 'Talk with the learner and their family about attendance.' })).toEqual({
      title: 'Attendance check-in',
      detail: 'Absent 10 and late 0 of 10 school days. Talk with the learner and their family about attendance.',
      lines: [],
      choices: [],
    });
    expect(suggestionView('intervention', { reason: 'submissions', detail: '2 of 3 pieces of work missing and 0 late.', action: 'Check in.' }).title).toBe('Missing work check-in');
  });

  it('tutors: each with their price, length and reviews', () => {
    expect(
      suggestionView('marketplace_tutor', {
        subject: 'Mathematics',
        reason: 'Your child is finding Mathematics hard at the moment.',
        tutors: [
          { id: 1, name: 'Ms. Kimani', price_minor: 25000, currency: 'UGX', minutes: 50, rating: 4.8, reviews: 12 },
          { id: 2, name: 'Mr. Okello', price_minor: 20000, currency: 'UGX', minutes: 30, rating: 0, reviews: 0 },
        ],
      }),
    ).toEqual({
      title: 'Tutors for Mathematics',
      detail: 'Your child is finding Mathematics hard at the moment.',
      lines: [],
      choices: [
        { id: 1, label: 'Ms. Kimani · UGX 25,000 for 50 min · ★ 4.8 (12)' },
        { id: 2, label: 'Mr. Okello · UGX 20,000 for 30 min · No reviews yet' },
      ],
    });
  });
});

describe('a learner at two schools', () => {
  it('is listed once, at their worst', () => {
    const list = [
      { id: 1, student: { id: 8 }, score: 62 },
      { id: 2, student: { id: 1 }, score: 27 },
      { id: 3, student: { id: 8 }, score: 32 },
    ];
    expect(worstPerLearner(list).map((r) => r.id)).toEqual([1, 2]);
  });
});
