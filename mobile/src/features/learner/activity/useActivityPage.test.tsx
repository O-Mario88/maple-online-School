/**
 * How the activity page moves as the learner works (Edwin's design of 24 Dec 2026). The page is one activity in
 * five tabs: handing in Part 1 opens Part 2 and takes the learner there, and what the server refuses is shown, not
 * swallowed. These run on the design build's sample, whose actions keep everything on the page.
 */
import { act, renderHook } from '@testing-library/react-native';

import type { DeviceCopy } from '@/lib/work/device-copy';
import { mock } from '@/mock';

import type { ActivityActions } from './activity-page';
import { type SampleStage, useSampleActivity } from './activity-sample';
import { useActivityPage } from './useActivityPage';
import type { Unsent } from './useUnsentWork';

const mockToast = jest.fn();
jest.mock('@/lib/toast', () => ({ toast: (...a: unknown[]) => mockToast(...a) }));

const sample = mock.learner.activityPage;

function usePage(stage: SampleStage, replace?: Partial<ActivityActions>, copy?: DeviceCopy<Unsent>) {
  const { view, actions } = useSampleActivity(sample, stage);
  return useActivityPage(view, replace ? { ...actions, ...replace } : actions, undefined, copy);
}

/** The device's copy of what Maple does not have yet, as the live page keeps it. */
function device(found: Unsent | null = null, full = false) {
  const copy = { now: found };
  const kept: DeviceCopy<Unsent> = {
    read: () => copy.now,
    keep: (work) => {
      if (full) return false;
      copy.now = work;
      return true;
    },
    drop: () => {
      copy.now = null;
    },
  };
  return { copy, kept };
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

describe('what the learner writes before Maple has it', () => {
  const task = (words: string) => ({ understand: { task: words, information: '' } });
  const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 450))));

  it('is kept on the device a moment after they write, and let go once it is saved', async () => {
    const { copy, kept } = device();
    const { result } = await renderHook(() => usePage('start', undefined, kept));
    expect(result.current.unsaved).toBe(false);

    await act(async () => result.current.change(task('Choose maize or beans')));
    expect(result.current.unsaved).toBe(true);
    await settle();
    expect(copy.now?.work.understand.task).toBe('Choose maize or beans');

    await act(async () => void (await result.current.save()));
    expect(copy.now).toBeNull();
    expect(result.current.unsaved).toBe(false);
  });

  it('is said to be on the device only once the device has it', async () => {
    const fine = await renderHook(() => usePage('start', undefined, device().kept));
    await act(async () => fine.result.current.change(task('Choose')));
    expect(fine.result.current.onDevice).toBe(false);
    await settle();
    expect(fine.result.current.onDevice).toBe(true);

    const full = await renderHook(() => usePage('start', undefined, device(null, true).kept));
    await act(async () => full.result.current.change(task('Choose')));
    await settle();
    expect(full.result.current.unsaved).toBe(true);
    expect(full.result.current.onDevice).toBe(false);
  });

  it('is kept when they leave at once', async () => {
    const { copy, kept } = device();
    const { result, unmount } = await renderHook(() => usePage('start', undefined, kept));
    await act(async () => result.current.change(task('Choose')));
    await act(async () => unmount());
    expect(copy.now?.work.understand.task).toBe('Choose');
  });

  it('stays on the device when the save does not go through', async () => {
    const { copy, kept } = device();
    const { result } = await renderHook(() => usePage('start', { save: async () => Promise.reject(new Error('No connection.')) }, kept));
    await act(async () => result.current.change(task('Choose')));
    await act(async () => void (await result.current.save()));
    expect(result.current.error).toBe('No connection.');
    expect(result.current.unsaved).toBe(true);
    await settle();
    expect(copy.now?.work.understand.task).toBe('Choose');
  });

  it('is on the page again when the activity is next opened', async () => {
    const first = device();
    const before = await renderHook(() => usePage('start', undefined, first.kept));
    await act(async () => before.result.current.change(task('Choose')));
    await act(async () => before.unmount());

    const { result } = await renderHook(() => usePage('start', undefined, device(first.copy.now).kept));
    expect(result.current.draft.understand.task).toBe('Choose');
    expect(result.current.unsaved).toBe(true);
  });

  it('is let go once the work is in: it can no longer be changed', async () => {
    const first = device();
    const before = await renderHook(() => usePage('start', undefined, first.kept));
    await act(async () => before.result.current.change(task('Choose')));
    await act(async () => before.unmount());

    const late = device(first.copy.now);
    const { result } = await renderHook(() => usePage('submitted', undefined, late.kept));
    expect(result.current.draft.understand.task).not.toBe('Choose');
    expect(late.copy.now).toBeNull();
  });

  it('is joined with what another device saved when the work is read again', async () => {
    const { kept } = device();
    const start = (await renderHook(() => useSampleActivity(sample, 'start'))).result.current;
    const { result, rerender } = await renderHook(({ words }: { words: string }) => {
      const view = { ...start.view, draft: { ...start.view.draft, understand: { ...start.view.draft.understand, information: words } } };
      return useActivityPage(view, start.actions, undefined, kept);
    }, { initialProps: { words: '' } });
    await act(async () => result.current.change({ understand: { task: 'Mine', information: '' } }));

    await rerender({ words: 'From the other phone' });

    expect(result.current.draft.understand).toEqual({ task: 'Mine', information: 'From the other phone' });
  });

  /** The page over work whose saves and readings the test decides. */
  const overTwoDevices = async (save: ActivityActions['save']) => {
    const start = (await renderHook(() => useSampleActivity(sample, 'start'))).result.current;
    const { kept } = device();
    return renderHook(({ words }: { words: string }) => {
      const view = { ...start.view, draft: { ...start.view.draft, understand: { task: words, information: '' } } };
      return useActivityPage(view, { ...start.actions, save }, undefined, kept);
    }, { initialProps: { words: '' } });
  };

  it('keeps the words of both devices when the other one’s arrive while a save is on its way and is then refused', async () => {
    let refuse: (e: Error) => void = () => undefined;
    const { result, rerender } = await overTwoDevices(() => new Promise<void>((_, reject) => (refuse = reject)));
    await act(async () => result.current.change(task('Mine')));
    await act(async () => void result.current.save());
    await rerender({ words: 'From the other phone' });
    await act(async () => refuse(new Error('Changed on another device.')));

    expect(result.current.draft.understand.task).toBe('From the other phone\n\nMine');
    expect(result.current.unsaved).toBe(true);
  });

  it('keeps what is written while a save is on its way, once, when the save is then read back', async () => {
    let took: () => void = () => undefined;
    const { result, rerender } = await overTwoDevices(() => new Promise<void>((resolve) => (took = resolve)));
    await act(async () => result.current.change(task('Choose')));
    await act(async () => void result.current.save());
    await act(async () => result.current.change(task('Choose a crop')));
    await act(async () => took());
    expect(result.current.draft.understand.task).toBe('Choose a crop');
    await rerender({ words: 'Choose' });

    expect(result.current.draft.understand.task).toBe('Choose a crop');
    expect(result.current.unsaved).toBe(true);
  });

  it('does not go back to the older words when a save is taken before it is read back', async () => {
    const { result } = await overTwoDevices(async () => undefined);
    await act(async () => result.current.change(task('Choose')));
    await act(async () => void (await result.current.save()));
    expect(result.current.draft.understand.task).toBe('Choose');
    expect(result.current.unsaved).toBe(false);
  });
});
