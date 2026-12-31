/**
 * An assignment's words between the learner's fingers and Maple: kept on the device until Maple has them, never sent
 * over words another device saved without the learner seeing both.
 */
import { act, renderHook } from '@testing-library/react-native';

import { ChangedElsewhereError } from '@/lib/work/changed-elsewhere';
import type { DeviceCopy } from '@/lib/work/device-copy';
import { assignmentWork } from '@/mock/assignment-work';

import type { UnsentDraft } from './useAutosave';
import { useWorkspace } from './useWorkspace';
import type { WorkActions, WorkPage } from './workspace';

const mockToast = jest.fn();
jest.mock('@/lib/toast', () => ({ toast: (...a: unknown[]) => mockToast(...a) }));

const page = (over: Partial<WorkPage> = {}): WorkPage =>
  ({ ...assignmentWork, thinking: null, solution: '', final_answer: '', code: '', code_language: '', version: 'v1', checklist: [], uploads: [], viva: { required: false }, editable: true, closed: false, ...over }) as unknown as WorkPage;

/** Maple with one piece of work: it refuses a save that names an older version than the one it holds. */
function maple(first: WorkPage) {
  const at = { page: first, count: 1, reachable: true };
  const take = (draft: object, version: string) => {
    if (!at.reachable) throw new Error('Maple could not be reached.');
    if (version !== at.page.version) throw new ChangedElsewhereError('You changed this work on another device.');
    at.count += 1;
    at.page = { ...at.page, ...draft, version: `v${at.count}` };
    return at.page.version;
  };
  const actions = {
    save: jest.fn(async (draft: object, version: string) => take(draft, version)),
    submit: jest.fn(async (draft: object, version: string) => void take(draft, version)),
    readAgain: jest.fn(async () => at.page),
  } as unknown as WorkActions;
  /** Another device of the learner's saves this. */
  const elsewhere = (draft: Partial<WorkPage>) => void take(draft, at.page.version);
  return { at, actions, elsewhere };
}

function device(found: UnsentDraft | null = null) {
  const kept = { now: found };
  const copy: DeviceCopy<UnsentDraft> = {
    read: () => kept.now,
    keep: (v) => {
      kept.now = v;
      return true;
    },
    drop: () => {
      kept.now = null;
    },
  };
  return { kept, copy };
}

const pass = (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));

beforeEach(() => {
  jest.useFakeTimers();
  mockToast.mockReset();
});
afterEach(() => jest.useRealTimers());

it('keeps unsent words on the device, and lets them go once Maple has them', async () => {
  const { at, actions } = maple(page());
  at.reachable = false;
  const { kept, copy } = device();
  const { result } = await renderHook(() => useWorkspace(at.page, actions, copy));
  await act(async () => result.current.write('Area is 100', '100'));
  await pass(1000);
  expect(result.current.saving).toBe('problem');
  expect(kept.now?.draft).toEqual({ solution: 'Area is 100', final_answer: '100' });

  at.reachable = true;
  await pass(8100);
  expect(at.page.solution).toBe('Area is 100');
  expect(result.current.saving).toBe('saved');
  expect(kept.now).toBeNull();
});

it('puts words kept from last time back on the page and sends them', async () => {
  const { at, actions } = maple(page());
  const { kept, copy } = device({ was: { solution: '' }, draft: { solution: 'Written on the bus' } });
  const { result } = await renderHook(() => useWorkspace(at.page, actions, copy));
  expect(result.current.typed.solution).toBe('Written on the bus');
  await pass(1000);
  expect(at.page.solution).toBe('Written on the bus');
  expect(kept.now).toBeNull();
});

it('lets kept words go when the work can no longer be changed', async () => {
  const { at, actions } = maple(page({ solution: 'Handed in', editable: false }));
  const { kept, copy } = device({ was: { solution: '' }, draft: { solution: 'Late' } });
  const { result } = await renderHook(() => useWorkspace(at.page, actions, copy));
  await pass(1000);
  expect(result.current.typed.solution).toBe('Handed in');
  expect(kept.now).toBeNull();
  expect(actions.save).not.toHaveBeenCalled();
});

it('joins words another device saved first, saves both, and tells the learner to look', async () => {
  const { at, actions, elsewhere } = maple(page());
  const { result } = await renderHook(() => useWorkspace(page(), actions));
  elsewhere({ solution: 'From the phone', final_answer: '10 m' });
  await act(async () => result.current.type({ solution: 'From the laptop' }));
  await pass(1000);

  expect(result.current.typed).toMatchObject({ solution: 'From the phone\n\nFrom the laptop', final_answer: '10 m' });
  expect(at.page.solution).toBe('From the phone\n\nFrom the laptop');
  expect(result.current.joins).toBe(1);
  expect(result.current.saving).toBe('saved');
  expect(mockToast).toHaveBeenCalledTimes(1);
});

it('says nothing when what Maple holds is this device’s own save, its answer lost', async () => {
  const { at, actions, elsewhere } = maple(page());
  const { result } = await renderHook(() => useWorkspace(page(), actions));
  elsewhere({ solution: 'Area is 100' });
  await act(async () => result.current.type({ solution: 'Area is 100' }));
  await pass(1000);
  expect(at.page.solution).toBe('Area is 100');
  expect(result.current.saving).toBe('saved');
  expect(mockToast).not.toHaveBeenCalled();
});

it('does not hand in words the learner has not seen joined', async () => {
  const { at, actions, elsewhere } = maple(page({ solution: 'Mine' }));
  const { result } = await renderHook(() => useWorkspace(page({ solution: 'Mine' }), actions));
  elsewhere({ solution: 'Mine, and more from the phone' });
  let sent = true;
  await act(async () => {
    sent = await result.current.submit();
  });
  expect(sent).toBe(false);
  expect(result.current.typed.solution).toBe('Mine, and more from the phone');

  await act(async () => {
    sent = await result.current.submit();
  });
  expect(sent).toBe(true);
  expect(at.page.solution).toBe('Mine, and more from the phone');
});
