/** "Activity log": everything that happened in the squads, narrowed by words, squad, kind and days, with the open event beside it. */
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { SearchField, Tap } from '@/components/ui';
import { ControlHeight, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { Face, IconTap, PageButton, PageCard } from '@/features/learner/activity/parts';
import { SelectBox } from '@/features/teacher/marking/marking-parts';
import type { IconName } from '@/lib/icons';

import { byDay, eventTime, eventWhen, LOG_GROUP, LOG_GROUP_LABEL, LOG_LABEL, LOG_PAGE, LOG_SPANS, type LogEvent, type LogGroup, type LogKind, pagerOf, squadOf } from './squads-page';
import { Badge, ChatDot, Quietly, Tile, type TileTone } from './squads-parts';
import type { SquadsPageState } from './useSquadsPage';

const TILES: Readonly<Record<LogKind, readonly [TileTone, IconName]>> = {
  session_ended: ['purple', 'video'],
  file_shared: ['blue', 'paperclip'],
  chat_paused: ['gold', 'shield'],
  chat_opened: ['green', 'chat'],
  chat_closed: ['gold', 'lock'],
  task_submitted: ['green', 'check'],
  task_assigned: ['purple', 'clipboard'],
  member_added: ['blue', 'userPlus'],
  member_removed: ['blue', 'person'],
  squad_created: ['green', 'people'],
  case_decided: ['gold', 'shield'],
  message_removed: ['red', 'trash'],
  message_restored: ['green', 'undo'],
  member_muted: ['gold', 'person'],
  member_unmuted: ['green', 'person'],
  settings_changed: ['blue', 'settings'],
  squad_ended: ['blue', 'lock'],
};

const EVENTS: readonly { readonly key: 'all' | LogGroup; readonly label: string }[] = [{ key: 'all', label: 'All events' }, ...(Object.keys(LOG_GROUP_LABEL) as LogGroup[]).map((key) => ({ key, label: LOG_GROUP_LABEL[key] }))];

export function LogFilters({ s, stacked }: { s: SquadsPageState; stacked: boolean }) {
  const { query, narrow, found } = s.log;
  const squads = [{ key: 'all', label: 'All squads' }, ...s.view.squads.map((q) => ({ key: q.id, label: q.name }))];
  const box = stacked ? styles.filterStacked : styles.filter;
  return (
    <View style={[ui.card, styles.filters, stacked && styles.filtersStacked]}>
      <View style={stacked ? styles.filterStacked : styles.filterWords}>
        <SearchField label="Search activity" value={query.words} onChangeText={(words) => narrow({ words })} />
      </View>
      <View style={box}>
        <SelectBox label="Squad" value={query.squad} options={squads} onChange={(squad) => narrow({ squad })} />
      </View>
      <View style={box}>
        <SelectBox label="Events" value={query.group} options={EVENTS} onChange={(group) => narrow({ group })} />
      </View>
      <View style={box}>
        <SelectBox icon="calendar" label="Days" value={query.span} options={LOG_SPANS} onChange={(span) => narrow({ span })} />
      </View>
      <PageButton icon="download" label="Export log" disabled={found.length === 0} onPress={() => s.actions.exportLog(found)} />
    </View>
  );
}

function EventRow({ s, event, phone }: { s: SquadsPageState; event: LogEvent; phone: boolean }) {
  const on = s.log.open?.id === event.id;
  const [tone, icon] = TILES[event.kind];
  const squad = squadOf(s.view.squads, event.squad)?.name ?? '';
  return (
    <Tap onPress={() => s.log.pick(event.id)} selected={on} label={`${eventTime(event)}, ${LOG_LABEL[event.kind]}, ${squad}, by ${event.by.short}`} style={[styles.row, on && styles.rowOn]} hoverStyle={styles.rowHover}>
      {on ? <View style={styles.rowBar} /> : null}
      <Text style={[ui.text, styles.colTime]}>{eventTime(event)}</Text>
      <View style={[ui.row, styles.colWhat]}>
        <Tile tone={tone} icon={icon} size={32} />
        <View style={ui.grow}>
          <Text style={ui.strong}>{LOG_LABEL[event.kind]}</Text>
          {phone ? <Text style={ui.quiet}>{`${squad} · ${event.by.short}`}</Text> : null}
        </View>
      </View>
      {phone ? null : <Text style={[ui.text, styles.colSquad]}>{squad}</Text>}
      {phone ? null : (
        <View style={[ui.row, styles.colBy]}>
          <Text style={[ui.text, ui.grow]} numberOfLines={1}>
            {event.by.short}
          </Text>
        </View>
      )}
      <Icon name="chevronRight" size={18} color={Maple.secondary} />
    </Tap>
  );
}

function PageBox({ says, label, icon, on = false, disabled = false, onPress }: { says: string; label?: string; icon?: IconName; on?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <Tap onPress={onPress} disabled={disabled} selected={on} label={says} style={[styles.pageBox, on && styles.pageBoxOn, disabled && styles.pageBoxOff]} hoverStyle={on ? undefined : styles.rowHover}>
      {icon ? <Icon name={icon} size={16} color={disabled ? Maple.disabledText : Maple.navy} /> : <Text style={[styles.pageText, on && styles.pageTextOn]}>{label}</Text>}
    </Tap>
  );
}

export function LogList({ s, phone }: { s: SquadsPageState; phone: boolean }) {
  const { query, narrow, found, shown, page, pages, setPage } = s.log;
  const first = (page - 1) * LOG_PAGE + 1;
  const sort = [
    { key: 'new' as const, label: 'Newest first' },
    { key: 'old' as const, label: 'Oldest first' },
  ];
  return (
    <PageCard
      title="Recent activity"
      icon="history"
      aside={<SelectBox plain label="Order" value={query.newestFirst ? 'new' : 'old'} options={sort} onChange={(k) => narrow({ newestFirst: k === 'new' })} />}>
      <View>
        {phone ? null : (
          <View style={styles.head}>
            <Text style={[styles.headText, styles.colTime]}>Time (EAT)</Text>
            <Text style={[styles.headText, styles.colWhat]}>Activity</Text>
            <Text style={[styles.headText, styles.colSquad]}>Squad</Text>
            <Text style={[styles.headText, styles.colBy]}>By</Text>
            <View style={styles.colGo} />
          </View>
        )}
        {byDay(shown, s.view.today).map((day) => (
          <View key={day.day}>
            <Text style={styles.day}>{day.label}</Text>
            {day.events.map((e) => (
              <View key={e.id} style={ui.line}>
                <EventRow s={s} event={e} phone={phone} />
              </View>
            ))}
          </View>
        ))}
        {found.length === 0 ? <Text style={[ui.text, styles.none]}>{s.view.log.length === 0 ? 'Nothing has happened in these squads yet.' : 'No event matches.'}</Text> : null}
      </View>
      {found.length > 0 ? (
        <View style={ui.between}>
          <Text style={ui.quiet}>{`${first}–${first + shown.length - 1} of ${found.length} events`}</Text>
          {pages > 1 ? (
            <View style={styles.pager} accessibilityLabel="Pages of events">
              <PageBox icon="chevronLeft" says="Previous page" disabled={page === 1} onPress={() => setPage(page - 1)} />
              {pagerOf(page, pages).map((n) => (
                <PageBox key={n} label={String(n)} says={`Page ${n}`} on={n === page} onPress={() => setPage(n)} />
              ))}
              <PageBox icon="chevronRight" says="Next page" disabled={page === pages} onPress={() => setPage(page + 1)} />
            </View>
          ) : null}
        </View>
      ) : null}
    </PageCard>
  );
}

export function LogDetails({ s, event }: { s: SquadsPageState; event: LogEvent }) {
  const [tone, icon] = TILES[event.kind];
  const group = LOG_GROUP[event.kind];
  return (
    <PageCard title="Event details" aside={<IconTap icon="close" label="Close event details" onPress={() => s.log.pick(null)} />}>
      <View style={[ui.row, styles.top]}>
        <Tile tone={tone} icon={icon} />
        <View style={[ui.grow, ui.stackTight]}>
          <Text style={ui.title}>{LOG_LABEL[event.kind]}</Text>
          <Text style={ui.quiet}>{eventWhen(event)}</Text>
        </View>
        <Badge label={LOG_GROUP_LABEL[group]} />
      </View>
      <View style={[ui.line, styles.fact]}>
        <Text style={[ui.strong, styles.factName]}>Squad</Text>
        <Text style={[ui.text, ui.grow]}>{squadOf(s.view.squads, event.squad)?.name ?? ''}</Text>
      </View>
      <View style={[ui.line, styles.fact]}>
        <Text style={[ui.strong, styles.factName]}>Action by</Text>
        <View style={[ui.row, ui.grow]}>
          <Face face={event.by.face} name={event.by.name} size={28} />
          <Text style={ui.strong}>{event.by.name}</Text>
        </View>
      </View>
      {event.from && event.to ? (
        <View style={styles.change}>
          <Text style={ui.strong}>Chat status</Text>
          <View style={ui.row}>
            <ChatDot chat={event.from} />
            <Icon name="arrowRight" size={18} color={Maple.secondary} />
            <ChatDot chat={event.to} />
          </View>
        </View>
      ) : null}
      {event.reason ? (
        <View style={ui.stackTight}>
          <Text style={ui.strong}>Reason</Text>
          <Text style={ui.text}>{event.reason}</Text>
        </View>
      ) : null}
      {group === 'moderation' ? <Quietly icon="lock" says="Visible to moderators only" /> : null}
      {event.case ? <PageButton block trailing="external" label="View moderation case" onPress={() => s.openCase(event.case)} /> : null}
    </PageCard>
  );
}

const styles = StyleSheet.create({
  filters: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: Space.sm },
  filtersStacked: { flexDirection: 'column', alignItems: 'stretch', flexWrap: 'nowrap' },
  filter: { flex: 1, minWidth: 160 },
  filterWords: { flex: 2, minWidth: 220 },
  filterStacked: { width: '100%' },
  head: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 40, paddingHorizontal: Space.sm, borderRadius: Radii.control, backgroundColor: Maple.blueSelected },
  headText: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  day: { ...TypeScale.label, fontWeight: '600', color: Maple.navy, paddingHorizontal: Space.sm, paddingVertical: Space.xs, borderRadius: Radii.control, backgroundColor: Maple.blueSoft },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 56, paddingHorizontal: Space.sm, paddingVertical: Space.xs },
  rowOn: { backgroundColor: Maple.blueSelected },
  rowHover: { backgroundColor: Maple.blueSoft },
  rowBar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3, backgroundColor: Maple.navy },
  colTime: { width: 84 },
  colWhat: { flex: 6, minWidth: 0 },
  colSquad: { flex: 5, minWidth: 0 },
  colBy: { flex: 4, minWidth: 0 },
  colGo: { width: 18 },
  none: { paddingVertical: Space.lg, textAlign: 'center' },
  pager: { flexDirection: 'row', gap: Space.xxs },
  pageBox: { minWidth: ControlHeight.compact, height: ControlHeight.compact, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  pageBoxOn: { borderColor: Maple.navy, backgroundColor: Maple.navy },
  pageBoxOff: { borderColor: Maple.disabledBorder, backgroundColor: Maple.disabledSurface },
  pageText: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  pageTextOn: { color: Maple.white },
  top: { alignItems: 'flex-start' },
  fact: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 44, paddingTop: Space.sm },
  factName: { width: 96 },
  change: { gap: Space.xs, padding: Space.sm, borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSoft },
});
