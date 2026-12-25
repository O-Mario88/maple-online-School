/** Maple Command › Users & Growth › User Management, on Edwin's three references of 21 Dec 2026. */
import { type ComponentRef, useRef, useState } from 'react';
import { type ScrollView, StyleSheet, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { Button, ErrorText } from '@/components/ui';
import { Space } from '@/constants/maple';
import type { CmdMe } from '@/features/command/kit/CommandFrame';
import type { CommandData } from '@/features/command/kit/CommandRoute';
import { prefersReducedMotion } from '@/lib/motion';

import { type UsersController, useSampleUsers } from './controller';
import { GrowthDesk, GrowthPhone } from './GrowthFrame';
import { DeskDirectory, PhoneDirectory, type RowAsk } from './UserDirectory';
import { DropOffCard, FunnelCard, KpiGrid, KpiStrip, PhoneDropOffs, PhoneFunnel } from './UserFigures';
import { DeskInspector, PhoneInspector, type Sheet } from './UserInspector';
import { AccessSheet, DetailsSheet, ExportSheet, TrailSheet } from './UserSheets';
import { DESK_ROWS, isFiltered, num, PHONE_ROWS, START_QUERY } from './usersGrowth';

export const USERS_TITLE = 'User Management';
/** Below this width the two charts stack. */
const PHONE = 600;

const NOBODY: ReadonlySet<number> = new Set();
type Exporting = 'all' | 'picked' | null;

/** What an export will hold, before it is made. */
const exportWhat = (u: UsersController, picked: ReadonlySet<number>, exporting: Exporting) => {
  if (exporting === 'picked') return `The ${num(picked.size)} chosen ${picked.size === 1 ? 'account' : 'accounts'}.`;
  return `${isFiltered(u.query) ? 'Only the accounts the search and filters show' : 'Every account'}: ${num(u.page.total)}.`;
};

/** The pop-ups, over whichever layout is showing. */
function Sheets({ u, sheet, onSheet, exporting, onExporting, picked }: { u: UsersController; sheet: Sheet | null; onSheet: (s: Sheet | null) => void; exporting: Exporting; onExporting: (e: Exporting) => void; picked: ReadonlySet<number> }) {
  const close = () => onSheet(null);
  return (
    <>
      {u.person && sheet === 'access' ? <AccessSheet key={u.person.id} p={u.person} act={u.act} onClose={close} /> : null}
      {u.person && sheet === 'trail' ? <TrailSheet p={u.person} events={u.events} onClose={close} /> : null}
      {u.person && sheet === 'details' ? <DetailsSheet p={u.person} onClose={close} /> : null}
      {exporting ? <ExportSheet what={exportWhat(u, picked, exporting)} save={(reason) => u.exportCsv(reason, exporting === 'picked' ? [...picked] : [])} onClose={() => onExporting(null)} /> : null}
    </>
  );
}

/** What couldn't be read, over what the page still shows. */
function Problem({ u }: { u: UsersController }) {
  if (!u.problem) return null;
  return (
    <View style={s.problem}>
      <ErrorText message={u.problem} />
      <Button label="Try again" icon="sync" variant="secondary" onPress={u.retry} />
    </View>
  );
}

const SHEET_OF: Readonly<Record<RowAsk, Sheet | null>> = { view: null, manage: 'access', trail: 'trail' };

export function UsersDesk({ me, u }: { me: CmdMe; u: UsersController }) {
  const [picked, setPicked] = useState(NOBODY);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [exporting, setExporting] = useState<Exporting>(null);
  const ask = (id: number, what: RowAsk) => {
    u.openPerson(id);
    setSheet(SHEET_OF[what]);
  };
  const flagged = () => u.setQuery({ ...START_QUERY, status: 'flagged' });
  return (
    <GrowthDesk me={me} page={USERS_TITLE} sample={u.summary.sample} days={u.days} onDays={u.setDays} onExport={() => setExporting('all')}>
      <Problem u={u} />
      <View style={s.columns}>
        <View style={s.main}>
          <KpiStrip data={u.summary} days={u.days} onFlagged={flagged} />
          <View style={s.charts}>
            <FunnelCard data={u.summary} days={u.days} />
            <DropOffCard data={u.summary} />
          </View>
          <DeskDirectory u={u} picked={picked} onPicked={setPicked} onAsk={ask} onExportPicked={() => setExporting('picked')} />
        </View>
        <DeskInspector key={u.person?.id} p={u.person} onSheet={setSheet} />
      </View>
      <Sheets u={u} sheet={sheet} onSheet={setSheet} exporting={exporting} onExporting={setExporting} picked={picked} />
    </GrowthDesk>
  );
}

export function UsersPhone({ me, u }: { me: CmdMe; u: UsersController }) {
  const phone = useWindowDimensions().width < PHONE;
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [exporting, setExporting] = useState<Exporting>(null);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const card = useRef(0);
  const list = useRef(0);
  const show = (y: number) => scroller.current?.scrollTo({ y, animated: !prefersReducedMotion() });
  const flagged = () => {
    u.setQuery({ ...START_QUERY, status: 'flagged' });
    show(list.current);
  };
  // The account opens in the card under the list, so the page moves to it.
  const open = (id: number) => {
    u.openPerson(id);
    show(card.current);
  };
  return (
    <GrowthPhone me={me} page={USERS_TITLE} sample={u.summary.sample} days={u.days} onDays={u.setDays} onExport={() => setExporting('all')} scroller={scroller}>
      <Problem u={u} />
      <KpiGrid data={u.summary} phone={phone} />
      <View style={phone ? s.stack : s.pair}>
        <View style={!phone && s.half}>
          <PhoneFunnel data={u.summary} />
        </View>
        <View style={!phone && s.half}>
          <PhoneDropOffs data={u.summary} onFlagged={flagged} />
        </View>
      </View>
      <View onLayout={(e) => (list.current = e.nativeEvent.layout.y)}>
        <PhoneDirectory u={u} phone={phone} onOpen={open} />
      </View>
      <View onLayout={(e) => (card.current = e.nativeEvent.layout.y)}>
        <PhoneInspector key={u.person?.id} p={u.person} onSheet={setSheet} />
      </View>
      <Sheets u={u} sheet={sheet} onSheet={setSheet} exporting={exporting} onExporting={setExporting} picked={NOBODY} />
    </GrowthPhone>
  );
}

export function UserManagementDesk({ c }: { c: CommandData }) {
  return <UsersDesk me={c.me} u={useSampleUsers(c, DESK_ROWS)} />;
}

export function UserManagementPhone({ c }: { c: CommandData }) {
  return <UsersPhone me={c.me} u={useSampleUsers(c, PHONE_ROWS)} />;
}

const s = StyleSheet.create({
  columns: { flexDirection: 'row', alignItems: 'stretch', gap: 10 },
  main: { flex: 1, minWidth: 0, gap: 10 },
  charts: { flexDirection: 'row', gap: 10 },
  pair: { flexDirection: 'row', gap: Space.md },
  problem: { alignItems: 'flex-start', gap: Space.xs },
  half: { flex: 1, minWidth: 0 },
  stack: { gap: Space.md },
});
