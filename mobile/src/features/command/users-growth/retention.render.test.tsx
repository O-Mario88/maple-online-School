/** Retention's controls: how cohorts are made up, the five filters, older rows, the broadcast, and rates that can't be read. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';
import { retention } from '@/mock/command-center/retention';

import { START_CUT } from './retention';
import type { RetentionController } from './retentionController';
import { RetentionDesk, RetentionPhone } from './RetentionViews';

// A menu measures where it opens, which a test has no layout for: its choices stand open here.
jest.mock('./PickMenu', () => {
  const { Pressable, View } = jest.requireActual('react-native');
  return {
    PickMenu: ({ label, picks, onPick }: { label: string; picks: { key: string; label: string }[]; onPick: (key: string) => void }) => (
      <View accessibilityLabel={label}>
        {picks.map((p) => (
          <Pressable key={p.key} accessibilityRole="button" accessibilityLabel={p.label} onPress={() => onPick(p.key)} />
        ))}
      </View>
    ),
  };
});

let mockPhoneApp = false;
jest.mock('@/lib/phone-app', () => ({ usePhoneApp: () => mockPhoneApp }));
// The phone's menu needs the whole shell around it.
jest.mock('@/components/shell/LearnerChrome', () => ({ NavDrawer: () => null }));

const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
const draw = (over: Partial<RetentionController>, wide = true) => {
  const r: RetentionController = { data: retention, period: '30d', setPeriod: jest.fn(), cut: START_CUT, narrow: jest.fn(), loading: false, problem: '', retry: jest.fn(), exportCsv: jest.fn(), ...over };
  const me = { name: 'Amina Kato', role: 'Global Administrator', notifications: 0 };
  return render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1536, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <QueryClientProvider client={client}>
        <ShellContext.Provider value={{ inShell: false, wide, contentWidth: 1536 }}>{wide ? <RetentionDesk me={me} r={r} /> : <RetentionPhone me={me} r={r} />}</ShellContext.Provider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
};
const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getAllByRole('button', { name }).at(-1)!));

test('counts cohorts by month, from a first payment, and for one country', async () => {
  const narrow = jest.fn();
  await draw({ narrow });

  await act(async () => fireEvent.press(screen.getByRole('radio', { name: 'Monthly' })));
  await press('By first paid subscription');
  await press('Every week on record');
  await press('Kenya');
  await press('Referral code');
  expect(narrow.mock.calls.map(([c]) => c)).toEqual([{ by: 'month' }, { basis: 'paid' }, { span: 'all' }, { country: 'KE' }, { source: 'referral_code' }]);
});

test('opens the older weeks and closes them again', async () => {
  await draw({});
  const weeks = () => screen.getAllByLabelText(/people: D1/).length;
  const all = retention.rates!.cohorts.length;

  expect(weeks()).toBe(7);
  await press(`Show ${all - 7} older weeks`);
  expect(weeks()).toBe(all);
  await press('Show the newest 7 only');
  expect(weeks()).toBe(7);
});

test('hands over to the broadcasts page and exports with a reason', async () => {
  const push = jest.spyOn(router, 'push').mockImplementation(() => undefined);
  const exportCsv = jest.fn().mockResolvedValue('Try again later.');
  await draw({ exportCsv });

  await press('Create broadcast');
  expect(push).toHaveBeenCalledWith('/command/communications/broadcasts');
  await press('Export CSV');
  await act(async () => fireEvent.changeText(screen.getByLabelText('Reason'), 'Monthly review'));
  await press('Export CSV');
  expect(exportCsv).toHaveBeenCalledWith('Monthly review');
  expect(screen.getByText('Try again later.')).toBeTruthy();
});

test.each([true, false])('keeps the counts and says so when the rates can’t be worked out (computer: %s)', async (wide) => {
  const retry = jest.fn();
  await draw({ data: { ...retention, rates: null }, retry }, wide);

  expect(screen.getByLabelText('Resurrected: 820')).toBeTruthy();
  expect(screen.getByLabelText('Monthly churn: —')).toBeTruthy();
  expect(screen.getByText(/the rates can’t be worked out just now/)).toBeTruthy();
  await press('Try again');
  expect(retry).toHaveBeenCalled();
});

test('says when nobody fits the filters, and marks growth that fell', async () => {
  const none = { ...retention.rates!, cohorts: [], reasons: [], trial: { value: null, change: null, points: [] }, renewal: { value: null, change: null, terms: [] } };
  await draw({ data: { ...retention, net: -11, rates: none } });

  expect(screen.getByLabelText('Net growth: −11')).toBeTruthy();
  expect(screen.getByLabelText('Signup date: No dates yet')).toBeTruthy();
  for (const words of [/followed long enough/, /free month ended/, /No school people/, /left in this period/]) expect(screen.getByText(words)).toBeTruthy();
});

test('the navy phone bar has a menu button on the web and tablets, and none in the phone apps', async () => {
  const onWeb = await draw({}, false);
  expect(screen.getByRole('button', { name: 'Menu' })).toBeTruthy();
  await onWeb.unmount();
  mockPhoneApp = true;
  await draw({}, false);
  expect(screen.queryByRole('button', { name: 'Menu' })).toBeNull();
  expect(screen.getByText('Maple Command')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Notifications' })).toBeTruthy();
  mockPhoneApp = false;
});
