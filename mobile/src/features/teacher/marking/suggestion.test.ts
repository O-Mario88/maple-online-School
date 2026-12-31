import type { components } from '@/lib/api/schema';

import { activity, attempt, queue, row } from './marking-live.fixtures';
import { assessmentBody, viewOf } from './marking-live';
import { type ApiSuggestion, placeLabel, rereadEvery, suggestionUse } from './suggestion';

type Detail = components['schemas']['MarkingSuggestionDetail'];

const criterion = (key: string, marks: number | null): Detail['criteria'][number] => ({ key, marks, level: 'developing', evidence: [], why: '', certainty: 'high', other_method: false, next_step: '' });

const suggestion = (over: Partial<ApiSuggestion> = {}, detail: Partial<Detail> = {}): ApiSuggestion => ({
  id: 5,
  status: 'ready',
  requested_at: '2026-12-25T10:00:00Z',
  finished_at: '2026-12-25T10:00:09Z',
  decision: '',
  problem: '',
  suggestion: {
    criteria: [criterion('c1', 3), criterion('c2', 4)],
    strengths: [{ text: 'Included the transport.', place: 'solve.0:1' }],
    difficulties: [{ text: 'Divided by the sales.', place: 'solve.1:0' }],
    interventions: ['Practise choosing the denominator.'],
    feedback: 'Look again at what you divide by.',
    checks: ['Task 1 has a photo or document.'],
    unsupported: 0,
    ...detail,
  },
  ...over,
});

const open = (s: ApiSuggestion | null) => viewOf(queue([row({ status: s?.status === 'ready' ? 'ai_ready' : 'awaiting' })]), '76', attempt({ suggestion: s }), '').open;

describe('a marking suggestion on the page', () => {
  it('stands beside empty marks and levels, with where each thing was seen', () => {
    const a = open(suggestion())?.assessment;
    expect(a?.released).toBe(false);
    expect(a?.criteria.map((c) => [c.suggested, c.marks, c.level])).toEqual([[3, null, null], [4, null, null]]);
    expect(a?.observations).toEqual({
      strengths: ['Included the transport. (Task 1, line 2)'],
      difficulties: ['Divided by the sales. (Task 2, line 1)'],
      interventions: ['Practise choosing the denominator.'],
      checks: ['Task 1 has a photo or document.'],
    });
  });

  it('leaves a criterion it could not judge to the teacher', () => {
    expect(open(suggestion({}, { criteria: [criterion('c1', null), criterion('c2', 4)] }))?.assessment?.criteria.map((c) => c.suggested)).toEqual([null, 4]);
  });

  it('shows nothing while it is being made, when it failed, or when nobody asked', () => {
    for (const s of [null, suggestion({ status: 'pending', suggestion: null }), suggestion({ status: 'failed', suggestion: null })]) expect(open(s)?.assessment).toBeNull();
  });

  it('goes with the marks, saying whether the teacher set it aside', () => {
    const input = { marks: [2, 2], levels: ['developing', 'developing'], feedback: 'Look again.', outcome: 'assessed' } as const;
    expect(assessmentBody(attempt({ suggestion: suggestion() }), { ...input, rejected: true }).suggestion).toEqual({ id: 5, rejected: true });
    expect(assessmentBody(attempt({ suggestion: suggestion() }), input).suggestion).toEqual({ id: 5, rejected: false });
    expect(assessmentBody(attempt(), input).suggestion).toBeNull();
    expect(activity.rubric.criteria).toHaveLength(2);
  });

  it('is read again only while the answer is to come', () => {
    expect(rereadEvery([suggestion({ status: 'pending', suggestion: null }), null])).toBeGreaterThan(0);
    expect(rereadEvery([suggestion(), null, undefined])).toBe(false);
    expect(suggestionUse(suggestion({ status: 'failed', suggestion: null }))).toBeNull();
  });

  it('names a place in the work as the page does', () => {
    expect(['solve.0:0', 'response:2', 'reflect', 'evidence:data_calculations'].map(placeLabel)).toEqual(['Task 1, line 1', 'Answer, line 3', 'Reflection', '']);
  });
});
