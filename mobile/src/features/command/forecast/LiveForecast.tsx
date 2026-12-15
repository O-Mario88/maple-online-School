/**
 * Maple Command › Finance › Financial Forecasting & Treasury Planning in real builds: renders the
 * approved ForecastDesk / ForecastPhone inside the finance frame on live Go API + PostgreSQL data.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { FinDesk, type FinMe, FinPhone } from '@/features/command/finance/FinKit';
import {
  FORECAST_PROMO,
  FORECAST_SEARCH,
  type ForecastData,
  ForecastDesk,
  type ForecastLive,
  ForecastPhone,
} from '@/features/command/finance/ForecastViews';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import { useForecastActions, useMapleForecast } from './forecast-api';
import { forecastBooks, forecastPackCsv } from './forecast-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };

export function LiveForecast(_: { title?: string }) {
  const { wide } = useShell();
  const q = useMapleForecast();
  const act = useForecastActions();
  const me = useMe();
  const unread = useUnreadCount();
  const person: FinMe = {
    name: me.data?.full_name ?? '',
    role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff',
    notifications: unread.data ?? 0,
  };
  const mapped = useMemo(() => (q.data ? forecastBooks(q.data) : null), [q.data]);
  const live = useMemo<ForecastLive | undefined>(() => {
    if (!mapped) return undefined;
    return {
      periods: mapped.periods,
      customScenario: mapped.customScenario,
      collectedInMonth: mapped.planning.treasury.collectedInMonth,
      lastRunAt: mapped.lastRunAt,
      runForecast: async (key) => {
        const out = await act.runForecast(key);
        return { id: out.run?.id, error: out.error };
      },
      saveCustomScenario: act.saveCustomScenario,
      saveAssumptions: act.saveAssumptions,
      exportPack: (scenario, collected, period) => {
        saveCsv(`maple-forecast-${mapped.ledger.TODAY}.csv`, forecastPackCsv(mapped.planning, scenario, collected, period)).catch(
          () => toast('Couldn’t save the export. Please try again.'),
        );
      },
    };
  }, [mapped, act]);

  if (mapped && live) {
    const c: ForecastData = {
      platformFinance: {
        me: person,
        ledger: mapped.ledger,
        planning: mapped.planning,
      },
    };
    return wide ? <ForecastDesk c={c} live={live} /> : <ForecastPhone c={c} live={live} />;
  }

  const frame = { platformFinance: { me: person } };
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load financial forecast." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading financial forecast" />
  );

  return wide ? (
    <FinDesk c={frame} sub="Forecasting" search={FORECAST_SEARCH} promo={FORECAST_PROMO}>
      {body}
    </FinDesk>
  ) : (
    <FinPhone c={frame} title="Forecasting" subtitle="Revenue, costs, cash and runway for FY2027.">
      {body}
    </FinPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
