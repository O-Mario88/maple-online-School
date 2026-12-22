/** Maple Command › Users & Growth › Retention, on Edwin's three references of 21 Dec 2026. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { Button, ErrorText } from '@/components/ui';
import { Maple, Space } from '@/constants/maple';
import type { CmdMe } from '@/features/command/kit/CommandFrame';
import type { CommandData } from '@/features/command/kit/CommandRoute';

import { GrowthDesk, GrowthPhone } from './GrowthFrame';
import { isNarrowed } from './retention';
import { BroadcastButton, ChurnCard, CurvesCard, CutRow, KpiStrip, RenewalCard, TrialCard } from './RetentionCards';
import { type RetentionController, useSampleRetention } from './retentionController';
import { CutChips, PhoneChurn, PhoneCurves, PhoneFigures, PhoneRenewal } from './RetentionPhoneCards';
import { CohortCard, PhoneCohorts } from './RetentionTable';
import { ExportSheet } from './UserSheets';
import { WINDOWS } from './usersGrowth';

export const RETENTION_TITLE = 'Retention';
const PHONE = 600;
const SMALL_GROUPS = 'Nobody is named in the file, and a group of fewer than five people reads “<5”.';

/** What couldn't be read, over what the page still shows. */
function Problem({ r }: { r: RetentionController }) {
  const missing = r.data.rates ? '' : 'The counts are up to date, but the rates can’t be worked out just now.';
  const text = r.problem || missing;
  if (!text) return null;
  return (
    <View style={s.problem}>
      <ErrorText message={text} />
      <Button label="Try again" icon="sync" variant="secondary" onPress={r.retry} />
    </View>
  );
}

function useExport(r: RetentionController) {
  const [open, setOpen] = useState(false);
  const what = `Retention of ${isNarrowed(r.cut) ? 'the people the filters show' : 'everyone'}, last ${WINDOWS.find((w) => w.key === r.period)!.words}.`;
  return { ask: () => setOpen(true), sheet: open ? <ExportSheet what={what} note={SMALL_GROUPS} save={r.exportCsv} onClose={() => setOpen(false)} /> : null };
}

/** Said aloud while the figures are being counted again; the page dims meanwhile. */
const Counting = ({ on }: { on: boolean }) => (on ? <Text style={s.counting} accessibilityLiveRegion="polite">Counting…</Text> : null);

export function RetentionDesk({ me, r }: { me: CmdMe; r: RetentionController }) {
  const { ask, sheet } = useExport(r);
  return (
    <GrowthDesk me={me} page={RETENTION_TITLE} sample={r.data.sample} days={r.period} onDays={r.setPeriod} onExport={ask} action={<BroadcastButton />}>
      <Problem r={r} />
      <View style={[s.desk, r.loading && s.dim]} aria-busy={r.loading}>
        <KpiStrip r={r} />
        <CutRow r={r} />
        <View style={[s.row, s.upper]}>
          <CohortCard r={r} />
          <CurvesCard r={r} />
        </View>
        <View style={s.row}>
          <TrialCard r={r} />
          <RenewalCard r={r} />
          <ChurnCard r={r} />
        </View>
      </View>
      <Counting on={r.loading} />
      {sheet}
    </GrowthDesk>
  );
}

export function RetentionPhone({ me, r }: { me: CmdMe; r: RetentionController }) {
  const phone = useWindowDimensions().width < PHONE;
  const { ask, sheet } = useExport(r);
  const half = !phone && s.half;
  return (
    <GrowthPhone me={me} page={RETENTION_TITLE} sample={r.data.sample} days={r.period} onDays={r.setPeriod} onExport={ask}>
      <Problem r={r} />
      <View style={[s.stack, r.loading && s.dim]} aria-busy={r.loading}>
        <PhoneFigures r={r} phone={phone} />
        <CutChips r={r} />
        <PhoneCohorts r={r} phone={phone} />
        <View style={phone ? s.stack : s.pair}>
          <View style={half}>
            <PhoneCurves r={r} />
          </View>
          <View style={half}>
            <PhoneRenewal r={r} />
          </View>
        </View>
        <PhoneChurn r={r} />
      </View>
      <Counting on={r.loading} />
      {sheet}
    </GrowthPhone>
  );
}

export function RetentionSampleDesk({ c }: { c: CommandData }) {
  return <RetentionDesk me={c.me} r={useSampleRetention(c)} />;
}

export function RetentionSamplePhone({ c }: { c: CommandData }) {
  return <RetentionPhone me={c.me} r={useSampleRetention(c)} />;
}

const s = StyleSheet.create({
  desk: { gap: 16 },
  dim: { opacity: 0.55 },
  row: { flexDirection: 'row', gap: 16 },
  upper: { alignItems: 'flex-start' },
  problem: { alignItems: 'flex-start', gap: Space.xs },
  pair: { flexDirection: 'row', gap: Space.md },
  half: { flex: 1, minWidth: 0 },
  stack: { gap: Space.md },
  counting: { fontSize: 12, lineHeight: 17, color: Maple.secondary },
});
