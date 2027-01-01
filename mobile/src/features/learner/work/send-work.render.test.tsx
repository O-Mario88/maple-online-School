/** Handing work in: asked once more, and the page is told only once it has really gone. */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { SendWork } from './SendWork';
import type { Workspace } from './useWorkspace';

const shop = (sent: boolean) => ({ canSubmit: true, busy: null, work: { attempts_max: 1, attempts_used: 0 }, submit: jest.fn(async () => sent) }) as unknown as Workspace;

it.each([
  [true, 1],
  [false, 0],
])('says it went when it did (%s)', async (sent, times) => {
  const onSent = jest.fn();
  const s = shop(sent);
  await render(<SendWork s={s} onSent={onSent} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Submit assignment' }));
  expect(s.submit).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Yes, submit' }));
  expect(s.submit).toHaveBeenCalledTimes(1);
  expect(onSent).toHaveBeenCalledTimes(times);
});
