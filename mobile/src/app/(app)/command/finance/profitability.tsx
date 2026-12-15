import { ProfitabilityDesk, ProfitabilityPhone } from '@/features/command/finance/ProfitabilityViews';
import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { LiveProfitability } from '@/features/command/profitability/LiveProfitability';

/** Maple Command › Finance › Unit Economics & Profitability (`/(command)/finance/profitability`). */
export default function ProfitabilityScreen() {
  return <CommandRoute desk={ProfitabilityDesk} phone={ProfitabilityPhone} live={LiveProfitability} title="Profitability" subtitle="Unit economics by region, curriculum and plan" />;
}
