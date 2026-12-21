/**
 * Centre verification's forms stay with the application they were opened for: when someone else has decided it
 * meanwhile, the page moves on to the next one, but the open form must never decide that one unread.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';
import { centreVerification as sample } from '@/mock/command-center/centre-verification';

import type { VerificationInput } from './centreVerification';
import { CentreVerificationDesk, type VerificationLive } from './CentreVerificationViews';

const [FIRST, SECOND] = sample.centres;
const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
const live = (approve: VerificationLive['approve']): VerificationLive => ({
  evidence: { fetch: () => new Promise(() => undefined), open: jest.fn() },
  check: jest.fn(),
  approve,
  sendBack: jest.fn(),
});
const page = (input: VerificationInput, on: VerificationLive) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1440, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={client}>
      <ShellContext.Provider value={{ inShell: false, wide: true, contentWidth: 1440 }}>
        <CentreVerificationDesk c={{ me: { name: 'Amina Kato', role: 'Global Administrator', notifications: 0 }, centreVerification: input }} live={on} />
      </ShellContext.Provider>
    </QueryClientProvider>
  </SafeAreaProvider>
);
const press = (name: string) => act(async () => fireEvent.press(screen.getAllByRole('button', { name }).at(-1)!));

test('an open form keeps deciding the application it was opened for', async () => {
  const approve = jest.fn().mockResolvedValue('This one isn’t waiting any more.');
  const on = live(approve);
  const view = await render(page(sample, on));

  await press('Approve');
  await view.rerender(page({ ...sample, centres: sample.centres.slice(1) }, on));

  expect(screen.getByText(`Approve ${FIRST.school.name}`)).toBeTruthy();
  expect(screen.queryByText(`Approve ${SECOND.school.name}`)).toBeNull();
  await press('Approve');
  await press('Approve');
  expect(approve.mock.calls.map(([item]) => item.id)).toEqual([FIRST.id, FIRST.id]);
  expect(screen.getByText('This one isn’t waiting any more.')).toBeTruthy();
});
