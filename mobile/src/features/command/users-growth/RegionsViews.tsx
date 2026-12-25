/** Maple Command › Users & Growth › Regions, on Edwin's three references of 21 Dec 2026. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { Button, ErrorText } from '@/components/ui';
import { Maple, Space } from '@/constants/maple';
import type { CmdMe } from '@/features/command/kit/CommandFrame';
import type { CommandData } from '@/features/command/kit/CommandRoute';

import { GrowthDesk, GrowthPhone } from './GrowthFrame';
import { CellCard, DemandCard, KpiStrip, LaunchCard, LeaderCard, MapCard, wordsOf } from './RegionsCards';
import { type RegionsController, useSampleRegions } from './regionsController';
import { PhoneCells, PhoneDemand, PhoneFigures, PhoneLaunches, PhoneLeaders, PhoneMap } from './RegionsPhoneCards';
import { BreakdownSheet, type Place, placeOf } from './RegionsSheet';
import { ExportSheet } from './UserSheets';

export const REGIONS_TITLE = 'Regions';
const PHONE = 600;
const SMALL_GROUPS = 'Nobody is named in the file, and a group of fewer than five people reads “<5”.';

/** What couldn't be read, over what the page still shows. */
function Problem({ r }: { r: RegionsController }) {
  const missing = r.data.rates ? '' : 'The counts are up to date, but growth, conversion and retention can’t be worked out just now.';
  const text = r.problem || missing;
  if (!text) return null;
  return (
    <View style={s.problem}>
      <ErrorText message={text} />
      <Button label="Try again" icon="sync" variant="secondary" onPress={r.retry} />
    </View>
  );
}

/** The page's two pop-ups: the export, and the breakdown by server region, country and district. */
function useSheets(r: RegionsController) {
  const [exporting, setExporting] = useState(false);
  const [place, setPlace] = useState<Place | null>(null);
  const words = wordsOf(r);
  return {
    ask: () => setExporting(true),
    openCountry: (country?: string) => setPlace(placeOf(r.data, country)),
    openCell: setPlace,
    sheets: (
      <>
        {exporting ? <ExportSheet what={`Every country and its districts, last ${words}.`} note={SMALL_GROUPS} save={r.exportCsv} onClose={() => setExporting(false)} /> : null}
        {place ? <BreakdownSheet data={r.data} words={words} start={place} onClose={() => setPlace(null)} /> : null}
      </>
    ),
  };
}

/** Said aloud while the figures are being counted again; the page dims meanwhile. */
const Counting = ({ on }: { on: boolean }) => (on ? <Text style={s.counting} accessibilityLiveRegion="polite">Counting…</Text> : null);

export function RegionsDesk({ me, r }: { me: CmdMe; r: RegionsController }) {
  const { ask, openCountry, openCell, sheets } = useSheets(r);
  return (
    <GrowthDesk me={me} page={REGIONS_TITLE} sample={r.data.sample} days={r.period} onDays={r.setPeriod} onExport={ask}>
      <Problem r={r} />
      <View style={[s.desk, r.loading && s.dim]} aria-busy={r.loading}>
        <KpiStrip r={r} />
        <View style={s.row}>
          <MapCard r={r} />
          <View style={s.right}>
            <LeaderCard r={r} onOpen={openCountry} />
            <CellCard r={r} onCell={openCell} />
          </View>
        </View>
        <View style={[s.row, s.lower]}>
          <LaunchCard r={r} />
          <DemandCard r={r} />
        </View>
      </View>
      <Counting on={r.loading} />
      {sheets}
    </GrowthDesk>
  );
}

export function RegionsPhone({ me, r }: { me: CmdMe; r: RegionsController }) {
  const phone = useWindowDimensions().width < PHONE;
  const { ask, openCountry, openCell, sheets } = useSheets(r);
  const half = !phone && s.half;
  const pair = phone ? s.stack : s.pair;
  return (
    <GrowthPhone me={me} page={REGIONS_TITLE} sample={r.data.sample} days={r.period} onDays={r.setPeriod} onExport={ask}>
      <Problem r={r} />
      <View style={[s.stack, r.loading && s.dim]} aria-busy={r.loading}>
        <PhoneFigures r={r} phone={phone} />
        <View style={pair}>
          <View style={half}>
            <PhoneMap r={r} />
          </View>
          <View style={half}>
            <PhoneLeaders r={r} onOpen={openCountry} />
          </View>
        </View>
        <PhoneCells r={r} onCell={openCell} />
        <View style={pair}>
          <View style={half}>
            <PhoneLaunches r={r} />
          </View>
          <View style={half}>
            <PhoneDemand r={r} />
          </View>
        </View>
      </View>
      <Counting on={r.loading} />
      {sheets}
    </GrowthPhone>
  );
}

export function RegionsSampleDesk({ c }: { c: CommandData }) {
  return <RegionsDesk me={c.me} r={useSampleRegions(c)} />;
}

export function RegionsSamplePhone({ c }: { c: CommandData }) {
  return <RegionsPhone me={c.me} r={useSampleRegions(c)} />;
}

const s = StyleSheet.create({
  desk: { gap: 13 },
  dim: { opacity: 0.55 },
  row: { flexDirection: 'row', gap: 14 },
  right: { flex: 1, minWidth: 0, gap: 12 },
  lower: { gap: 20 },
  problem: { alignItems: 'flex-start', gap: Space.xs },
  pair: { flexDirection: 'row', gap: Space.md },
  half: { flex: 1, minWidth: 0 },
  stack: { gap: Space.md },
  counting: { fontSize: 12, lineHeight: 17, color: Maple.secondary },
});
