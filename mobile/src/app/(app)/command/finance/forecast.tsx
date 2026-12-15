import { ForecastDesk, ForecastPhone } from '@/features/command/finance/ForecastViews';
import { LiveForecast } from '@/features/command/forecast/LiveForecast';
import { CommandRoute } from '@/features/command/kit/CommandRoute';

/** Maple Command › Finance › Financial Forecasting & Treasury Planning (`/(command)/finance/forecast`). */
export default function ForecastScreen() {
  return <CommandRoute desk={ForecastDesk} phone={ForecastPhone} live={LiveForecast} title="Forecasting" subtitle="Revenue, costs, cash and runway" />;
}
