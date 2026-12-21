/** Engagement's controls: the period, the six filters, and what the page says when its rates can't be worked out. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';
import { engagement } from '@/mock/command-center/engagement';

import { EVERYONE } from './engagement';
import type { EngagementController } from './engagementController';
import { EngagementDesk } from './EngagementViews';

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

const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
const draw = (over: Partial<EngagementController>) => {
  const e: EngagementController = { data: engagement, period: '30d', setPeriod: jest.fn(), segment: EVERYONE, narrow: jest.fn(), loading: false, problem: '', retry: jest.fn(), exportCsv: jest.fn(), ...over };
  return render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1536, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <QueryClientProvider client={client}>
        <ShellContext.Provider value={{ inShell: false, wide: true, contentWidth: 1536 }}>
          <EngagementDesk me={{ name: 'Amina Kato', role: 'Global Administrator', notifications: 0 }} e={e} />
        </ShellContext.Provider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
};
const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getAllByRole('button', { name }).at(-1)!));

test('narrows to one platform and to the term, and exports with a reason', async () => {
  const [narrow, setPeriod, exportCsv] = [jest.fn(), jest.fn(), jest.fn().mockResolvedValue('Try again later.')];
  await draw({ narrow, setPeriod, exportCsv, data: { ...engagement, choices: { ...engagement.choices, term: true } } });

  expect(screen.getByLabelText('Platform: All platforms')).toBeTruthy();
  await press('Android');
  expect(narrow).toHaveBeenCalledWith({ platform: 'android' });
  await press('This term');
  expect(setPeriod).toHaveBeenCalledWith('term');

  await press('Export aggregated data');
  await act(async () => fireEvent.changeText(screen.getByLabelText('Reason'), 'Monthly review'));
  await press('Export CSV');
  expect(exportCsv).toHaveBeenCalledWith('Monthly review');
  expect(screen.getByText('Try again later.')).toBeTruthy();
});

test('keeps the counts and says so when the rates can’t be worked out', async () => {
  const retry = jest.fn();
  await draw({ data: { ...engagement, rates: null }, retry });

  expect(screen.getByLabelText('DAU: 24,800')).toBeTruthy();
  expect(screen.getByLabelText('Stickiness: —')).toBeTruthy();
  expect(screen.getByText(/the rates can’t be worked out just now/)).toBeTruthy();
  await press('Try again');
  expect(retry).toHaveBeenCalled();
});

test('says that teaching figures can’t be divided by role', async () => {
  await draw({ segment: { ...EVERYONE, role: 'student' } });
  expect(screen.getByLabelText('Role: Student')).toBeTruthy();
  expect(screen.getByText('By region and institution only')).toBeTruthy();
});
