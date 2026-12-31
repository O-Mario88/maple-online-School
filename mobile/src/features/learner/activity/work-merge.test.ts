import type { Answer, WorkDraft } from './activity-page';
import { mergeAnswers, mergeDraft } from './work-merge';

const blank: WorkDraft = {
  step: 'understand',
  understand: { task: '', information: '' },
  plan: { strategies: [], why: '', steps: ['', ''], prediction: '' },
  solve: { answers: ['', ''], changes: [], checks: [] },
  reflect: {},
};
const withTask = (task: string): WorkDraft => ({ ...blank, understand: { ...blank.understand, task } });

describe('work written on two devices', () => {
  it('keeps what only this device changed', () => {
    expect(mergeDraft(blank, withTask('mine'), blank)).toEqual(withTask('mine'));
  });

  it('takes what only the other device changed', () => {
    expect(mergeDraft(blank, blank, withTask('theirs'))).toEqual(withTask('theirs'));
  });

  it('keeps each box from the device that wrote in it', () => {
    const mine = { ...blank, solve: { ...blank.solve, answers: ['25,000', ''] } };
    const theirs = { ...blank, solve: { ...blank.solve, answers: ['', '30,000'] }, reflect: { change: 'Check transport' } };
    const both = mergeDraft(blank, mine as WorkDraft, theirs as WorkDraft);
    expect(both.solve.answers).toEqual(['25,000', '30,000']);
    expect(both.reflect).toEqual({ change: 'Check transport' });
  });

  it('loses neither when both wrote in one box: the learner sees both and chooses', () => {
    expect(mergeDraft(withTask('Choose'), withTask('Choose maize'), withTask('Choose beans')).understand.task).toBe('Choose beans\n\nChoose maize');
  });

  it('does not write the same words twice', () => {
    expect(mergeDraft(blank, withTask('Choose maize '), withTask('Choose maize')).understand.task).toBe('Choose maize ');
    expect(mergeDraft(blank, withTask('Choose'), withTask('Choose maize')).understand.task).toBe('Choose maize');
    // Merged once already, then read again.
    expect(mergeDraft(withTask('Choose'), withTask('Choose beans\n\nChoose maize'), withTask('Choose beans')).understand.task).toBe('Choose beans\n\nChoose maize');
  });

  it('takes a choice whole, never half of each', () => {
    const mine = { ...blank, plan: { ...blank.plan, strategies: ['table'] } } as unknown as WorkDraft;
    const theirs = { ...blank, plan: { ...blank.plan, strategies: ['formula', 'diagram'] } } as unknown as WorkDraft;
    expect(mergeDraft(blank, mine, theirs).plan.strategies).toEqual(['table']);
  });

  it('keeps the furthest step either device reached', () => {
    expect(mergeDraft(blank, { ...blank, step: 'plan' }, { ...blank, step: 'solve' }).step).toBe('solve');
  });

  it('merges the second part question by question', () => {
    const base: Answer[] = [{ text: '' }, { choice: '' }, { figures: { cost: '' } }];
    const mine: Answer[] = [{ text: 'Buy C' }, { choice: '' }, { figures: { cost: '32,000' } }];
    const theirs: Answer[] = [{ text: '' }, { choice: 'D' }, { figures: { cost: '', total: '5' } }];
    expect(mergeAnswers(base, mine, theirs)).toEqual([{ text: 'Buy C' }, { choice: 'D' }, { figures: { cost: '32,000', total: '5' } }]);
  });
});
