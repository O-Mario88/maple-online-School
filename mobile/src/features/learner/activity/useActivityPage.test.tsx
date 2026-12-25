/**
 * How the activity page moves as the learner works (Edwin's design of 24 Dec 2026). The page is one activity in
 * five tabs: handing in Part 1 opens Part 2 and takes the learner there, and what the server refuses is shown, not
 * swallowed. These run on the design build's sample, whose actions keep everything on the page.
 */
import { act, renderHook } from '@testing-library/react-native';

import { mock } from '@/mock';

import type { ActivityActions } from './activity-page';
import { type SampleStage, useSampleActivity } from './activity-sample';
import { useActivityPage } from './useActivityPage';

const mockToast = jest.fn();
jest.mock('@/lib/toast', () => ({ toast: (...a: unknown[]) => mockToast(...a) }));

const sample = mock.learner.activityPage;

function usePage(stage: SampleStage, replace?: Partial<ActivityActions>) {
  const { view, actions } = useSampleActivity(sample, stage);
  return useActivityPage(view, replace ? { ...actions, ...replace } : actions);
}

const tabState = (page: ReturnType<typeof usePage>, key: string) => page.tabs.find((t) => t.key === key)?.state;

describe('the activity page as the learner works', () => {
  it('starts on the activity with Part 2 locked', async () => {
    const { result } = await renderHook(() => usePage('start'));

    expect(result.current.tab).toBe('activity');
    expect(tabState(result.current, 'part2')).toBe('locked');
  });

  it('takes the learner to Part 2 once Part 1 is handed in', async () => {
    const { result } = await renderHook(() => usePage('start'));

    await act(async () => {
      await result.current.handIn();
    });

    expect(tabState(result.current, 'part2')).toBe('open');
    expect(result.current.tab).toBe('part2');
    expect(result.current.view.editable).toBe(false);
  });

  it('stays on the activity and shows the reason when the hand-in is refused', async () => {
    const refuse = { handIn: async () => Promise.reject(new Error('Your work is past its closing time.')) };
    const { result } = await renderHook(() => usePage('start', refuse));

    await act(async () => {
      await result.current.handIn();
    });

    expect(result.current.tab).toBe('activity');
    expect(result.current.error).toBe('Your work is past its closing time.');
    expect(tabState(result.current, 'part2')).toBe('locked');
  });

  it('keeps the learner on Part 2 with the discussion open once Part 2 is handed in', async () => {
    const { result } = await renderHook(() => usePage('part2'));
    expect(result.current.tab).toBe('part2');
    expect(result.current.view.discussion?.closed).toBeTruthy();

    await act(async () => {
      await result.current.handInPartTwo();
    });

    expect(result.current.tab).toBe('part2');
    expect(result.current.view.partTwo?.handedIn).toBe(true);
    expect(result.current.view.discussion?.closed).toBeFalsy();
  });

  it('shows the work and the answers the sample holds once they are handed in, as the seeded learners have them', async () => {
    const start = await renderHook(() => usePage('start'));
    const part2 = await renderHook(() => usePage('part2'));
    const submitted = await renderHook(() => usePage('submitted'));

    expect(start.result.current.view.draft.understand.task).toBe('');
    expect(part2.result.current.view.draft).toEqual(sample.work);
    expect(part2.result.current.view.partTwo?.answers).toEqual([]);
    expect(submitted.result.current.view.partTwo?.answers).toEqual(sample.partTwo.answers);
    expect(sample.work.solve.answers).toHaveLength(sample.tasks.length);
    expect(sample.partTwo.answers).toHaveLength(sample.partTwo.questions.length);
  });

  it('names the learner the feedback is written to among the squad', () => {
    const first = sample.results.feedback.split(',')[0];

    expect(sample.squad.members.some((m) => m.name.startsWith(`${first} `))).toBe(true);
  });

  it('lands on the results once the work is marked', async () => {
    const { result } = await renderHook(() => usePage('assessed'));

    expect(result.current.tab).toBe('results');
    expect(tabState(result.current, 'followup')).toBe('open');
  });

  it('holds the hand-in while a file is on its way, and only once one was chosen', async () => {
    const files: { chosen?: () => void; kept?: () => void } = {};
    const attach: ActivityActions['attach'] = (_where, _from, sending) => {
      files.chosen = sending;
      return new Promise((done) => {
        files.kept = done;
      });
    };
    const handIn = jest.fn(async () => undefined);
    const { result } = await renderHook(() => usePage('start', { attach, handIn }));

    await act(async () => result.current.attach?.('task:1', 'file'));
    expect(result.current.adding).toBeNull();
    await act(async () => files.chosen?.());
    expect(result.current.adding).toBe('task:1');
    await act(async () => result.current.handIn());
    expect(handIn).not.toHaveBeenCalled();
    expect(result.current.error).toBe('Your file is still being added. Submit once it is there.');

    await act(async () => files.kept?.());
    expect(result.current.adding).toBeNull();
    await act(async () => result.current.handIn());
    expect(handIn).toHaveBeenCalledTimes(1);
  });

  it('says why a file was not added, opened or removed', async () => {
    const refuse = (why: string) => async () => Promise.reject(new Error(why));
    const { result } = await renderHook(() => usePage('start', { attach: refuse('Too large.'), openFile: refuse('Not there.'), removeFile: refuse('Handed in.') }));

    await act(async () => result.current.attach?.('task:1', 'file'));
    await act(async () => result.current.openFile?.({ id: 1, where: 'task:1', name: 'a.pdf', path: '/a/' }));
    await act(async () => result.current.removeFile(1));

    expect(mockToast.mock.calls).toEqual([['Too large.'], ['Not there.'], ['Handed in.']]);
  });

  it('records a step reached and marks the draft saved', async () => {
    const { result } = await renderHook(() => usePage('start'));

    await act(async () => {
      await result.current.moveTo('plan');
    });

    expect(result.current.showing).toBe('plan');
    expect(result.current.draft.step).toBe('plan');
    expect(result.current.saved).toBe(true);
  });
});
