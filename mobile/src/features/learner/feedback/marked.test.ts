import { assignmentFeedback } from '@/mock/assignment-feedback';

import { boldParts, dayText, lostMarks, practiceScore, sharePercent, zoomStep } from './marked';

const NOW = new Date('2026-12-21T12:00:00+03:00');

describe('dayText', () => {
  it('names the weekday of the last week, and adds the date before that', () => {
    expect(dayText('Marked', '2026-12-16T09:00:00+03:00', NOW)).toBe('Marked Wed');
    expect(dayText('Submitted', '2026-12-07T09:00:00+03:00', NOW)).toBe('Submitted Mon 7 Dec');
    expect(dayText('Marked', '2026-12-21T09:00:00+03:00', NOW)).toBe('Marked today');
    expect(dayText('Marked', '2026-12-14T09:00:00+03:00', NOW)).toBe('Marked Mon 14 Dec');
  });
});

describe('boldParts', () => {
  const bold = (text: string) => boldParts(text).filter((p) => p.bold).map((p) => p.text);

  it('sets formulas and units with a power apart, and keeps every word', () => {
    const { comment } = assignmentFeedback;
    expect(bold(comment)).toEqual(['F = ma', 'm/s²']);
    expect(boldParts(comment).map((p) => p.text).join('')).toBe(comment);
    expect(bold('Good work on the graph.')).toEqual([]);
  });
});

describe('marks', () => {
  it('turns a criterion into a share, and one with no marks into 0', () => {
    expect(sharePercent(3, 5)).toBe(60);
    expect(sharePercent(0, 0)).toBe(0);
  });

  it('lists where marks were lost', () => {
    expect(lostMarks(assignmentFeedback.criteria).map((c) => [c.key, c.lost])).toEqual([['accuracy', 2]]);
  });

  it('marks a practice try', () => {
    expect(practiceScore(assignmentFeedback.practice.questions, [1, 2, 0, 0, 1])).toBe(4);
  });
});

describe('zoomStep', () => {
  it('moves one step and stops at the ends', () => {
    expect(zoomStep(100, 1)).toBe(125);
    expect(zoomStep(50, -1)).toBe(50);
    expect(zoomStep(200, 1)).toBe(200);
  });
});

describe('the sample marked work', () => {
  it('adds up to its mark', () => {
    const { criteria, score, max_score, percent } = assignmentFeedback;
    expect(criteria.reduce((sum, c) => sum + c.score, 0)).toBe(score);
    expect(criteria.reduce((sum, c) => sum + c.max, 0)).toBe(max_score);
    expect(sharePercent(score, max_score)).toBe(percent);
  });

  it('gives each practice question four different options and one answer among them', () => {
    for (const q of assignmentFeedback.practice.questions) {
      expect(new Set(q.options).size).toBe(4);
      expect(q.options[q.answer]).toBeDefined();
    }
  });
});
