/** Maple Command › Users & Growth › Engagement, on Edwin's three references of 21 Dec 2026. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { Button, ErrorText } from '@/components/ui';
import { Maple, Space } from '@/constants/maple';
import type { CmdMe } from '@/features/command/kit/CommandFrame';
import type { CommandData } from '@/features/command/kit/CommandRoute';

import { ExportCard, FilterRow, FrequencyCard, KpiRow, MasteryCard, ProductCard, StaffCard, TrendCard } from './EngagementCards';
import { EVERYONE, periodWords, type Segment } from './engagement';
import { type EngagementController, useSampleEngagement } from './engagementController';
import { FigureGrid, FilterChips, PhoneFrequency, PhoneMastery, PhoneProducts, PhoneStaff, PhoneTrend } from './EngagementPhoneCards';
import { GrowthDesk, GrowthPhone } from './GrowthFrame';
import { ExportSheet } from './UserSheets';
import { TERM, WINDOWS } from './usersGrowth';

export const ENGAGEMENT_TITLE = 'Engagement';
const PHONE = 600;
const SMALL_GROUPS = 'Nobody is named in the file, and a group of fewer than five people reads “<5”.';

const periodsOf = (e: EngagementController) => (e.data.choices.term ? [...WINDOWS, TERM] : WINDOWS);
const isNarrowed = (s: Segment) => (Object.keys(EVERYONE) as (keyof Segment)[]).some((k) => s[k] !== '');

/** What couldn't be read, over what the page still shows. */
function Problem({ e }: { e: EngagementController }) {
  const missing = e.data.rates ? '' : 'The counts are up to date, but the rates can’t be worked out just now.';
  const text = e.problem || missing;
  if (!text) return null;
  return (
    <View style={s.problem}>
      <ErrorText message={text} />
      <Button label="Try again" icon="sync" variant="secondary" onPress={e.retry} />
    </View>
  );
}

function useExport(e: EngagementController) {
  const [open, setOpen] = useState(false);
  const what = `Engagement of ${isNarrowed(e.segment) ? 'the people the filters show' : 'everyone'}, ${periodWords(e.period)}.`;
  return { ask: () => setOpen(true), sheet: open ? <ExportSheet what={what} note={SMALL_GROUPS} save={e.exportCsv} onClose={() => setOpen(false)} /> : null };
}

/** Said aloud while the figures are being counted again; the page dims meanwhile. */
const Counting = ({ on }: { on: boolean }) => (on ? <Text style={s.counting} accessibilityLiveRegion="polite">Counting…</Text> : null);

export function EngagementDesk({ me, e }: { me: CmdMe; e: EngagementController }) {
  const { ask, sheet } = useExport(e);
  return (
    <GrowthDesk me={me} page={ENGAGEMENT_TITLE} sample={e.data.sample} days={e.period} onDays={e.setPeriod} periods={periodsOf(e)} onExport={ask}>
      <Problem e={e} />
      <View style={[s.desk, e.loading && s.dim]} aria-busy={e.loading}>
        <KpiRow e={e} />
        <FilterRow e={e} />
        <View style={[s.row, s.over]}>
          <TrendCard e={e} />
          <FrequencyCard e={e} />
        </View>
        <View style={s.row}>
          <ProductCard e={e} />
          <MasteryCard e={e} />
        </View>
        <View style={s.row}>
          <StaffCard e={e} />
          <ExportCard onExport={ask} />
        </View>
      </View>
      <Counting on={e.loading} />
      {sheet}
    </GrowthDesk>
  );
}

export function EngagementPhone({ me, e }: { me: CmdMe; e: EngagementController }) {
  const phone = useWindowDimensions().width < PHONE;
  const { ask, sheet } = useExport(e);
  const half = !phone && s.half;
  return (
    <GrowthPhone me={me} page={ENGAGEMENT_TITLE} sample={e.data.sample} days={e.period} onDays={e.setPeriod} periods={periodsOf(e)} onExport={ask}>
      <Problem e={e} />
      <View style={[s.stack, e.loading && s.dim]} aria-busy={e.loading}>
        <FigureGrid e={e} phone={phone} />
        <FilterChips e={e} />
        <View style={phone ? s.stack : s.pair}>
          <View style={half}>
            <PhoneTrend e={e} />
          </View>
          <View style={half}>
            <PhoneFrequency e={e} />
          </View>
        </View>
        <PhoneProducts e={e} />
        <View style={phone ? s.stack : s.pair}>
          <View style={half}>
            <PhoneMastery e={e} />
          </View>
          <View style={half}>
            <PhoneStaff e={e} />
          </View>
        </View>
      </View>
      <Counting on={e.loading} />
      {sheet}
    </GrowthPhone>
  );
}

export function EngagementSampleDesk({ c }: { c: CommandData }) {
  return <EngagementDesk me={c.me} e={useSampleEngagement(c)} />;
}

export function EngagementSamplePhone({ c }: { c: CommandData }) {
  return <EngagementPhone me={c.me} e={useSampleEngagement(c)} />;
}

const s = StyleSheet.create({
  desk: { gap: 11 },
  dim: { opacity: 0.55 },
  row: { flexDirection: 'row', gap: 12 },
  over: { zIndex: 1 },
  problem: { alignItems: 'flex-start', gap: Space.xs },
  pair: { flexDirection: 'row', gap: Space.md },
  half: { flex: 1, minWidth: 0 },
  stack: { gap: Space.md },
  counting: { fontSize: 12, lineHeight: 17, color: Maple.secondary },
});
