/** User Management's controls: a change of access needs a choice and a reason, and only the chosen accounts are exported. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';
import * as sample from '@/mock/command-center/users-growth';

import { changed, type UsersController } from './controller';
import { UsersDesk } from './UserManagementViews';
import { type Query, samplePage, samplePerson, START_QUERY } from './usersGrowth';

const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
const ROWS = 3;

function Page({ over }: { over: Partial<UsersController> }) {
  const [query, set] = useState<Query>(START_QUERY);
  const u: UsersController = {
    summary: sample.summary,
    days: '30d',
    setDays: jest.fn(),
    page: samplePage(sample, query, ROWS),
    query,
    setQuery: (q) => set((was) => changed(was, q)),
    search: jest.fn(),
    loading: false,
    person: samplePerson(sample, sample.person.id),
    problem: '',
    retry: jest.fn(),
    openPerson: jest.fn(),
    act: jest.fn(),
    events: jest.fn(),
    exportCsv: jest.fn(),
    ...over,
  };
  return (
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1536, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <QueryClientProvider client={client}>
        <ShellContext.Provider value={{ inShell: false, wide: true, contentWidth: 1536 }}>
          <UsersDesk me={{ name: 'Amina Kato', role: 'Global Administrator', notifications: 0 }} u={u} />
        </ShellContext.Provider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
const press = (name: string | RegExp, role: 'button' | 'checkbox' | 'radio' = 'button') => act(async () => fireEvent.press(screen.getAllByRole(role, { name }).at(-1)!));
const reason = (text: string) => act(async () => fireEvent.changeText(screen.getByLabelText('Reason'), text));

test('a change of access is sent only with a choice and a reason, and a refusal is shown', async () => {
  const send = jest.fn().mockResolvedValue('That can’t be done as the account stands.');
  await render(<Page over={{ act: send }} />);

  await press('Manage access');
  await press('Choose what to do');
  expect(screen.getByText('Choose what to do.')).toBeTruthy();
  await press('Suspend account', 'radio');
  await reason('  no ');
  await press('Suspend account');
  expect(send).not.toHaveBeenCalled();
  await reason('  Reported by the school  ');
  await press('Suspend account');

  expect(send).toHaveBeenCalledWith('suspend', 'Reported by the school');
  expect(screen.getByText('That can’t be done as the account stands.')).toBeTruthy();
});

test('an admin is told they can’t change their own account', async () => {
  await render(<Page over={{ person: { ...samplePerson(sample, sample.person.id)!, actions: [] } }} />);

  await press('Manage access');

  expect(screen.getByText(/You can’t change your own account here/)).toBeTruthy();
  expect(screen.queryByLabelText('Reason')).toBeNull();
});

test('accounts chosen on several pages are exported together, and no others', async () => {
  const save = jest.fn().mockResolvedValue('');
  await render(<Page over={{ exportCsv: save }} />);
  const first = samplePage(sample, START_QUERY, ROWS).results[0];
  const second = samplePage(sample, { ...START_QUERY, page: 2 }, ROWS).results[1];

  await press(`Choose ${first.name}`, 'checkbox');
  await press(/^2$|page 2/i);
  await press(`Choose ${second.name}`, 'checkbox');
  await press('Export the chosen accounts');
  await reason('Term report');
  await press('Export CSV');

  expect(save).toHaveBeenCalledWith('Term report', [first.id, second.id]);
});

test('Flagged shows only the accounts to review', async () => {
  await render(<Page over={{}} />);

  await press(/^Flagged: /);

  expect(screen.getByText('Brian K.')).toBeTruthy();
  expect(screen.queryByText('David M.')).toBeNull();
});
