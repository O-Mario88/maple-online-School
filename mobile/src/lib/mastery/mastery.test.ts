import { formatPct, gapCategoryLabel, statusDisplay } from './mastery';

describe('mastery intelligence display helpers', () => {
  test('never displays NaN, Infinity, or undefined percentages (§74)', () => {
    expect(formatPct(74.5)).toBe('75%');
    expect(formatPct(0)).toBe('0%');
    expect(formatPct(null)).toBe('—');
    expect(formatPct(undefined)).toBe('—');
    expect(formatPct(Number.NaN)).toBe('—');
    expect(formatPct(Number.POSITIVE_INFINITY)).toBe('—');
  });

  test('maps every mastery status to encouraging, accurate labels (§23)', () => {
    expect(statusDisplay('mastered')).toEqual({ label: 'Mastered', tone: 'good' });
    expect(statusDisplay('proficient')).toEqual({ label: 'Proficient', tone: 'accent' });
    expect(statusDisplay('mastery_evidence_incomplete')).toEqual({
      label: 'Evidence incomplete',
      tone: 'warning',
    });
    expect(statusDisplay('not_yet_assessed')).toEqual({
      label: 'Not yet assessed',
      tone: 'neutral',
    });
  });

  test('maps gap categories to learner-friendly academic descriptions (§45)', () => {
    expect(gapCategoryLabel('practical_competency_gap')).toBe('Practical competency');
    expect(gapCategoryLabel('calculation_accuracy_gap')).toBe('Calculation accuracy');
    expect(gapCategoryLabel('insufficient_assessment_evidence')).toBe('More evidence needed');
  });
});
