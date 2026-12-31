import { stepChoice } from './next-choice';
import { currentToast } from './toast';

describe('stepChoice', () => {
  it('moves to the next choice, and from the last to the first', () => {
    const chose = jest.fn();
    stepChoice('Term 1', ['Term 1', 'Term 2'], chose);
    stepChoice('Term 2', ['Term 1', 'Term 2'], chose);
    expect(chose.mock.calls).toEqual([['Term 2'], ['Term 1']]);
  });

  it('says it is the only choice when there is no other', () => {
    const chose = jest.fn();
    stepChoice('Main Campus', ['Main Campus'], chose);
    expect(chose).not.toHaveBeenCalled();
    expect(currentToast()).toBe('“Main Campus” is the only choice here.');
  });
});
