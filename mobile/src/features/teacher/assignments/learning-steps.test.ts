import { guidanceOf, NO_STEPS } from './learning-steps';

it('asks for no steps unless the teacher chooses some', () => {
  expect(guidanceOf(NO_STEPS)).toBeUndefined();
});

it('sends the prompts that were written, trimmed', () => {
  expect(guidanceOf({ support: 'guided', prompts: { plan: ' What first? ', reflect: '  ' } })).toEqual({ mode: 'guided', prompts: { plan: 'What first?' } });
  expect(guidanceOf({ support: 'light', prompts: {} })).toEqual({ mode: 'light' });
});

it('leaves prompts out of work done without them, even when some were typed first', () => {
  expect(guidanceOf({ support: 'exam', prompts: { plan: 'What first?' } })).toEqual({ mode: 'exam' });
});
