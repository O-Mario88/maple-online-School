/** User Management's figures: who is registered, the sign-up funnel, and where people leave it. */
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { Growth, Maple, Radii, Space } from '@/constants/maple';
import { Card } from '@/features/portal/PortalParts';
import type { IconName } from '@/lib/icons';

import { CHANNELS, changeText, type Figure, num, pct, roleSplit, share, STAGES, stageRoles, STOPS, type Summary, type Days, WINDOWS } from './usersGrowth';

type StageKey = Summary['funnel'][number]['key'];
const wordsOf = (days: Days) => WINDOWS.find((w) => w.key === days)!.words;

function Change({ figure, unit, warn }: { figure: Figure; unit: '%' | ' pp'; warn?: boolean }) {
  const c = changeText(figure, unit);
  if (!c) return <Text style={s.small}>No earlier figure</Text>;
  const amber = warn ? c.up : !c.up;
  const color = amber ? Growth.amberText : Growth.mintText;
  return (
    <View style={[s.change, { backgroundColor: amber ? Growth.amberTint : Growth.mint }]}>
      <Icon name={c.up ? 'arrowUp' : 'arrowDown'} size={14} color={color} />
      <Text style={[s.changeText, { color }]}>{c.text}</Text>
    </View>
  );
}

function Kpi({ icon, label, value, figure, unit, warn, note, flex, onPress }: { icon: IconName; label: string; value: string; figure: Figure; unit: '%' | ' pp'; warn?: boolean; note?: string; flex: number; onPress?: () => void }) {
  const body = (
    <>
      <View style={s.kpiTop}>
        <Icon name={icon} size={30} color={Maple.navy} />
        <View>
          <Text style={s.kpiLabel}>{label}</Text>
          <Text style={s.kpiValue}>{value}</Text>
        </View>
      </View>
      <View style={s.kpiNote}>
        <Change figure={figure} unit={unit} warn={warn} />
        {note && figure.change !== null ? <Text style={s.note} numberOfLines={1}>{note}</Text> : null}
      </View>
    </>
  );
  if (!onPress) return <View style={[s.kpi, { flex }]}>{body}</View>;
  return (
    <Tap label={`${label}: ${value}. Show them in the directory`} onPress={onPress} style={[s.kpi, { flex }]} hoverStyle={s.hover}>
      {body}
    </Tap>
  );
}

export function KpiStrip({ data, days, onFlagged }: { data: Summary; days: Days; onFlagged: () => void }) {
  const split = roleSplit(data);
  const line = (from: number) => (
    <View style={s.split}>
      {split.slice(from, from + 2).map((r, i) => (
        <View key={r.label} style={s.splitCell}>
          {i > 0 ? <View style={s.splitRule} /> : null}
          <Text style={s.splitText}>
            {`${r.label} `}
            <Text style={s.splitCount}>{r.count}</Text>
            {` (${r.share})`}
          </Text>
        </View>
      ))}
    </View>
  );
  return (
    <Card style={s.strip}>
      <View style={[s.kpi, s.registered]}>
        <View style={[s.kpiTop, s.registeredTop]}>
          <Icon name="people" size={34} color={Maple.navy} />
          <View>
            <Text style={s.kpiLabel}>Registered</Text>
            <Text style={[s.kpiValue, s.kpiBig]}>{num(data.registered)}</Text>
          </View>
        </View>
        <View>
          {line(0)}
          {line(2)}
        </View>
      </View>
      <View style={s.rule} />
      <Kpi flex={1.85} icon="userPlus" label="New signups" value={num(data.signups.value)} figure={data.signups} unit="%" note={`vs. prior ${wordsOf(days)}`} />
      <View style={s.rule} />
      <Kpi flex={1.3} icon="shield" label="Verified" value={pct(data.verified.value)} figure={data.verified} unit=" pp" />
      <View style={s.rule} />
      <Kpi flex={1.3} icon="layers" label="Trial to paid" value={pct(data.paid.value)} figure={data.paid} unit=" pp" />
      <View style={s.rule} />
      <Kpi flex={1.1} icon="flag" label="Flagged" value={num(data.flagged.value)} figure={data.flagged} unit="%" warn onPress={onFlagged} />
    </Card>
  );
}

/** Who reached the stage last pressed. */
function StageRoles({ data, open }: { data: Summary; open: StageKey }) {
  const stage = data.funnel.find((f) => f.key === open)!;
  return (
    <View style={s.stageRoles} accessibilityLiveRegion="polite">
      <Text style={s.small}>{`${STAGES[open].means}:`}</Text>
      {stageRoles(stage).map((r) => (
        <Text key={r.label} style={s.small}>
          {`${r.label} `}
          <Text style={s.splitCount}>{r.count}</Text>
        </Text>
      ))}
    </View>
  );
}

const useStage = () => {
  const [open, setOpen] = useState<StageKey | null>(null);
  return { open, toggle: (k: StageKey) => setOpen((was) => (was === k ? null : k)) };
};

/** How wide a stage's bar is, of the space it has: its share, but never too short for its number. */
const barWidth = (p: number) => `${15 + p * 0.85}%` as const;

export function FunnelCard({ data, days }: { data: Summary; days: Days }) {
  const { open, toggle } = useStage();
  return (
    <Card style={[s.card, s.funnel]}>
      <View>
        <Text style={s.cardTitle}>Signup funnel</Text>
        <Text style={s.cardSub}>{`User journey from first visit to activation (last ${wordsOf(days)})`}</Text>
      </View>
      <View style={s.bars}>
        {data.funnel.map((f, i) => {
          const last = i === data.funnel.length - 1;
          return (
            <Tap key={f.key} label={`${STAGES[f.key].label}: ${num(f.count)}, ${share(f.pct)}. Show who they are`} expanded={open === f.key} onPress={() => toggle(f.key)} style={s.barRow} hoverStyle={s.fade}>
              <Text style={s.barLabel}>{STAGES[f.key].label}</Text>
              <View style={s.fill}>
                <LinearGradient colors={last ? [Growth.amber, Growth.amberFill] : i === 0 ? [Growth.teal, Growth.teal] : [Growth.tealLight, Growth.tealLight]} style={[s.bar, { width: barWidth(f.pct) }]}>
                  <Text style={s.barValue}>{num(f.count)}</Text>
                </LinearGradient>
              </View>
              <View style={s.share}>
                <Text style={s.shareText}>{share(f.pct)}</Text>
              </View>
            </Tap>
          );
        })}
      </View>
      {open ? <StageRoles data={data} open={open} /> : null}
    </Card>
  );
}

export function DropOffCard({ data }: { data: Summary }) {
  return (
    <Card style={[s.card, s.dropOff]}>
      <View>
        <Text style={s.cardTitle}>Drop-off analysis</Text>
        <Text style={s.cardSub}>Where users leave the signup flow and key referral sources.</Text>
      </View>
      <View style={s.dropRow}>
        <View style={s.stops}>
          <View style={s.stopRow}>
            <Text style={[s.colHead, s.fill]}>Drop-off point</Text>
            <Text style={[s.colHead, s.users]}>Users</Text>
            <Text style={[s.colHead, s.rate]}>Drop-off rate</Text>
          </View>
          {data.stops.map((x, i) => (
            <View key={x.key} style={[s.stopRow, i > 0 && s.line]} accessible accessibilityLabel={`${STOPS[x.key]?.label ?? x.key}: ${num(x.count)} people, ${share(x.pct)}`}>
              <Icon name={STOPS[x.key]?.icon ?? 'info'} size={18} color={Maple.navy} />
              <Text style={[s.cell, s.fill]}>{STOPS[x.key]?.label ?? x.key}</Text>
              <Text style={[s.cell, s.users]}>{num(x.count)}</Text>
              <View style={[s.rate, s.rateBar]}>
                <View style={[s.rateFill, { width: `${Math.min(100, x.pct * 1.22)}%` }]} />
                <Text style={s.rateText}>{share(x.pct)}</Text>
              </View>
            </View>
          ))}
        </View>
        <View style={s.channels}>
          <Text style={[s.colHead, s.channelHead]}>Referral channels</Text>
          {data.channels.map((x, i) => (
            <View key={x.key} style={[s.channel, i > 0 && s.line]}>
              <Icon name={CHANNELS[x.key]?.icon ?? 'link'} size={16} color={Maple.navy} />
              <Text style={[s.cell, s.fill]}>{CHANNELS[x.key]?.label ?? x.key}</Text>
              <Text style={s.cell}>
                {num(x.count)}
                <Text style={s.cellQuiet}>{` (${share(x.pct)})`}</Text>
              </Text>
            </View>
          ))}
        </View>
      </View>
    </Card>
  );
}

export function KpiGrid({ data, phone }: { data: Summary; phone: boolean }) {
  const tiles = [
    { label: 'Registered', value: num(data.registered) },
    { label: 'New signups', value: num(data.signups.value) },
    { label: 'Verified', value: pct(data.verified.value) },
    { label: 'Trial to paid', value: pct(data.paid.value), good: true },
  ];
  return (
    <Card style={s.grid}>
      {tiles.map((t, i) => (
        <View key={t.label} style={[s.tile, phone && s.tilePhone, (phone ? i % 2 === 1 : i > 0) && s.tileLeft, phone && i > 1 && s.line]} accessible accessibilityLabel={`${t.label}: ${t.value}`}>
          <Text style={[s.tileLabel, phone && s.tileLabelPhone]}>{t.label}</Text>
          <Text style={[s.tileValue, phone && s.tileValuePhone, t.good && s.tileGood]}>{t.value}</Text>
        </View>
      ))}
    </Card>
  );
}

function ThinBar({ value, amber }: { value: number; amber: boolean }) {
  return (
    <View style={s.thin}>
      <LinearGradient start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} colors={amber ? [Growth.amberBar, Growth.amberBar] : [Growth.tealDeep, Growth.tealEnd]} style={[s.thinFill, { width: `${Math.min(100, value)}%` }]} />
    </View>
  );
}

export function PhoneFunnel({ data }: { data: Summary }) {
  const { open, toggle } = useStage();
  return (
    <Card style={s.phoneCard}>
      <Text style={s.phoneTitle}>Signup funnel</Text>
      {data.funnel.map((f, i) => (
        <Tap key={f.key} label={`${STAGES[f.key].label}: ${num(f.count)}, ${pct(f.pct)}. Show who they are`} expanded={open === f.key} onPress={() => toggle(f.key)} style={[s.phoneStage, i > 0 && s.line]} hoverStyle={s.fade}>
          <View style={s.fill}>
            <Text style={s.phoneLabel}>{STAGES[f.key].label}</Text>
            <Text style={s.phoneSub}>{pct(f.pct)}</Text>
            <ThinBar value={f.pct} amber={i === 1} />
          </View>
          <Text style={s.phoneValue}>{num(f.count)}</Text>
        </Tap>
      ))}
      {open ? <StageRoles data={data} open={open} /> : null}
    </Card>
  );
}

export function PhoneDropOffs({ data, onFlagged }: { data: Summary; onFlagged: () => void }) {
  return (
    <Card style={s.phoneCard}>
      <Text style={s.phoneTitle}>Onboarding drop-offs</Text>
      {data.stops.map((x, i) => (
        <View key={x.key} style={[s.phoneStop, i > 0 && s.line]}>
          <View style={s.fill}>
            <Text style={s.phoneLabel}>{STOPS[x.key]?.short ?? STOPS[x.key]?.label ?? x.key}</Text>
            <ThinBar value={x.pct} amber={i === 1} />
          </View>
          <Text style={s.phoneValue}>{share(x.pct)}</Text>
        </View>
      ))}
      <View style={[s.phoneFlagged, s.line]}>
        <Text style={[s.phoneLabel, s.fill]}>Flagged accounts</Text>
        <Tap label={`${num(data.flagged.value)} flagged accounts to review. Show them in the directory`} onPress={onFlagged} style={s.review} hoverStyle={s.fade}>
          <Text style={s.reviewText}>{`${num(data.flagged.value)} to review`}</Text>
        </Tap>
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  hover: { backgroundColor: Maple.subtle },
  fade: { opacity: 0.75 },
  line: { borderTopWidth: 1, borderTopColor: Maple.border },
  small: { fontSize: 12, lineHeight: 17, color: Maple.secondary },
  note: { fontSize: 11.2, lineHeight: 17, color: Maple.body },
  strip: { flexDirection: 'row', alignItems: 'stretch', paddingVertical: Space.md, paddingHorizontal: Space.xs, borderRadius: Radii.card },
  rule: { width: 1, backgroundColor: Maple.border },
  kpi: { minWidth: 0, justifyContent: 'space-between', gap: Space.xs, paddingHorizontal: Space.sm, alignItems: 'center' },
  registered: { flex: 3.15, alignItems: 'stretch', paddingHorizontal: Space.xs },
  registeredTop: { paddingLeft: Space.md },
  kpiTop: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  kpiLabel: { fontSize: 13, lineHeight: 18, fontWeight: '500', color: Maple.body },
  kpiValue: { fontSize: 25, lineHeight: 31, fontWeight: '700', color: Maple.navy, letterSpacing: -0.4 },
  kpiBig: { fontSize: 30, lineHeight: 36 },
  kpiNote: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 34, paddingBottom: 8 },
  split: { flexDirection: 'row' },
  splitCell: { flexDirection: 'row', alignItems: 'center' },
  splitRule: { width: 1, height: 11, marginHorizontal: 7, backgroundColor: Maple.borderStrong },
  splitText: { fontSize: 11.2, lineHeight: 19, color: Maple.body },
  splitCount: { fontWeight: '600', color: Maple.navy },
  change: { flexDirection: 'row', alignItems: 'center', gap: 3, height: 22, paddingHorizontal: 7, borderRadius: 6 },
  changeText: { fontSize: 12.5, lineHeight: 17, fontWeight: '600' },
  card: { gap: Space.sm, padding: Space.md, borderRadius: Radii.card },
  cardTitle: { fontSize: 17, lineHeight: 23, fontWeight: '700', color: Maple.navy, letterSpacing: -0.2 },
  cardSub: { fontSize: 12, lineHeight: 17, color: Maple.secondary },
  funnel: { flex: 1 },
  dropOff: { flex: 1.27 },
  bars: { gap: 9 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  barLabel: { width: 74, textAlign: 'right', marginRight: 8, fontSize: 13, lineHeight: 18, color: Maple.navy },
  bar: { height: 27, justifyContent: 'center', alignItems: 'flex-end', paddingRight: 9, borderRadius: 5 },
  barValue: { fontSize: 14, lineHeight: 18, fontWeight: '700', color: Maple.white },
  share: { width: 50, height: 24, alignItems: 'center', justifyContent: 'center', borderRadius: 5, backgroundColor: Maple.blueSoft },
  shareText: { fontSize: 13, lineHeight: 18, fontWeight: '500', color: Maple.navy },
  stageRoles: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs, paddingTop: Space.xs, borderTopWidth: 1, borderTopColor: Maple.border },
  dropRow: { flexDirection: 'row', gap: Space.sm },
  stops: { flex: 1.52 },
  stopRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: 30, paddingVertical: 4 },
  colHead: { fontSize: 11.8, lineHeight: 17, fontWeight: '600', color: Maple.navy },
  cell: { fontSize: 11.8, lineHeight: 17, color: Maple.navy },
  cellQuiet: { color: Maple.secondary },
  users: { width: 38, textAlign: 'right' },
  rate: { width: 80, marginLeft: 6 },
  rateBar: { height: 21, justifyContent: 'center', borderRadius: 4, backgroundColor: Growth.amberSoft, overflow: 'hidden' },
  rateFill: { position: 'absolute', top: 0, bottom: 0, left: 0, backgroundColor: Growth.amberFill },
  rateText: { paddingLeft: 8, fontSize: 12, lineHeight: 16, fontWeight: '600', color: Growth.amberText },
  channels: { flex: 1, paddingLeft: Space.sm, borderLeftWidth: 1, borderLeftColor: Maple.border },
  channelHead: { paddingBottom: 4 },
  channel: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 25 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', padding: 0, borderRadius: Radii.card, overflow: 'hidden' },
  tile: { flexBasis: 0, flexGrow: 1, paddingHorizontal: Space.md, paddingTop: Space.md, paddingBottom: Space.lg },
  tilePhone: { flexBasis: '50%', paddingHorizontal: Space.sm, paddingTop: 10, paddingBottom: 10 },
  tileLeft: { borderLeftWidth: 1, borderLeftColor: Maple.border },
  tileLabel: { fontSize: 14.5, lineHeight: 20, color: Maple.secondary },
  tileLabelPhone: { fontSize: 12.5, lineHeight: 17 },
  tileValue: { fontSize: 25, lineHeight: 34, fontWeight: '700', color: Maple.navy, letterSpacing: -0.4 },
  tileValuePhone: { fontSize: 19, lineHeight: 26 },
  tileGood: { color: Growth.tealText },
  phoneCard: { flexGrow: 1, padding: Space.md, borderRadius: Radii.card },
  phoneTitle: { fontSize: 17, lineHeight: 24, fontWeight: '700', color: Maple.navy, paddingBottom: Space.md },
  phoneStage: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingVertical: Space.sm },
  phoneStop: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingVertical: Space.sm },
  phoneLabel: { fontSize: 14.5, lineHeight: 19, fontWeight: '600', color: Maple.navy },
  phoneSub: { fontSize: 13, lineHeight: 18, color: Maple.secondary },
  phoneValue: { fontSize: 14.5, lineHeight: 20, fontWeight: '700', color: Maple.navy, minWidth: 48, textAlign: 'right' },
  thin: { height: 8, marginTop: 8, borderRadius: 4, backgroundColor: Growth.track, overflow: 'hidden' },
  thinFill: { height: 8, borderRadius: 4 },
  phoneFlagged: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingTop: Space.sm },
  review: { minHeight: 26, justifyContent: 'center', paddingHorizontal: 9, borderRadius: 6, backgroundColor: Growth.amberTint },
  reviewText: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: Growth.amberText },
});
