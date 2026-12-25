/** Regions' controls: the map's countries, the breakdown, server regions, launch links, the export and missing rates. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';
import { regions } from '@/mock/command-center/regions';

import type { RegionsController } from './regionsController';
import { RegionsDesk, RegionsPhone } from './RegionsViews';

// The phone's menu needs the whole shell around it.
jest.mock('@/components/shell/LearnerChrome', () => ({ NavDrawer: () => null }));

const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
const draw = (over: Partial<RegionsController>, wide = true) => {
  const r: RegionsController = { data: regions, period: '30d', setPeriod: jest.fn(), loading: false, problem: '', retry: jest.fn(), exportCsv: jest.fn(), ...over };
  const me = { name: 'Amina Kato', role: 'Global Administrator', notifications: 0 };
  return render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1536, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <QueryClientProvider client={client}>
        <ShellContext.Provider value={{ inShell: false, wide, contentWidth: 1536 }}>{wide ? <RegionsDesk me={me} r={r} /> : <RegionsPhone me={me} r={r} />}</ShellContext.Provider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
};
const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getAllByRole('button', { name }).at(-1)!));
/** The map draws once it knows how wide it is. */
const measure = () => act(async () => fireEvent(screen.getByTestId('adoption-map'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 850, height: 720 } } }));

test('describes Uganda on the map first, then the country that is chosen', async () => {
  await draw({});
  await measure();

  expect(screen.getByText('Users: 24,280')).toBeTruthy();
  await press(/^Nigeria: 28,140 users/);
  expect(screen.getByText('Users: 28,140')).toBeTruthy();
  await press(/^United Kingdom: 3,240 users/);
  expect(screen.getByText('Users: 3,240')).toBeTruthy();
});

test('breaks a country down by district, and moves between server regions and countries', async () => {
  await draw({});

  await press(/^Kenya \(KE\): Users 41,760/);
  expect(screen.getByLabelText(/^Nairobi: /)).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByRole('radio', { name: 'West Africa' })));
  expect(screen.queryByLabelText(/^Nairobi: /)).toBeNull();
  await press(/^Nigeria \(NG\): 28,140 users/);
  expect(screen.getByLabelText(/^Lagos: /)).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByRole('radio', { name: 'Compare countries' })));
  expect(screen.getByLabelText(/^Kenya: Growth \+18%, Kept \d+%, UGX per user 3,220/)).toBeTruthy();
});

test('opens a server region on its health and the laws it answers to', async () => {
  await draw({});

  await press(/^cell-za-01, Southern Africa: Degraded/);
  expect(screen.getByText(/^cell-za-01: Degraded, 118 ms/)).toBeTruthy();
  expect(screen.getByText(/^Data-protection laws: South Africa: Protection of Personal Information Act/)).toBeTruthy();
});

test('sends launch readiness to the pages that settle it', async () => {
  const push = jest.spyOn(router, 'push').mockImplementation(() => undefined);
  await draw({});

  for (const name of [/^Kenya: .*Open Curricula/, /^Kenya: payments.*Open Integrations/, /^Kenya: tax residency Local/]) await act(async () => fireEvent.press(screen.getByRole('link', { name })));
  expect(push.mock.calls.map(([to]) => to)).toEqual(['/command/curricula', '/command/finance/integrations', '/command/finance/tax']);
});

test('exports with a reason', async () => {
  const exportCsv = jest.fn().mockResolvedValue('Try again later.');
  await draw({ exportCsv });

  await press('Export CSV');
  await act(async () => fireEvent.changeText(screen.getByLabelText('Reason'), 'Board meeting'));
  await press('Export CSV');
  expect(exportCsv).toHaveBeenCalledWith('Board meeting');
  expect(screen.getByText('Try again later.')).toBeTruthy();
});

test.each([true, false])('keeps the counts and says so when growth can’t be worked out (computer: %s)', async (wide) => {
  const retry = jest.fn();
  await draw({ data: { ...regions, rates: null }, retry }, wide);

  expect(screen.getByLabelText('Active countries: 8')).toBeTruthy();
  expect(screen.getByLabelText(/^Kenya.*Users 41,760.*Growth —/)).toBeTruthy();
  expect(screen.getByText(/can’t be worked out just now/)).toBeTruthy();
  await press('Try again');
  expect(retry).toHaveBeenCalled();
});

test('opens the breakdown from a phone, and says when nobody is waiting', async () => {
  await draw({ data: { ...regions, demand: [] } }, false);

  expect(screen.getByText(/Nobody has asked for another curriculum/)).toBeTruthy();
  await press('District breakdown');
  expect(screen.getByText('Regional breakdown')).toBeTruthy();
  expect(screen.getByLabelText(/^Uganda \(UG\): 24,280 users/)).toBeTruthy();
});
