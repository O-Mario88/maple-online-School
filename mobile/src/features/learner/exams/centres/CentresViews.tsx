/**
 * Discover Exam Centres (Edwin's School Connect mockup 03, approved 19 Dec 2026): the verified centres taking
 * external candidates for a sitting, with filters, and the learner's saved shortlist to compare and apply from. The
 * design build draws the sample; the real page passes its actions (LiveCentres).
 */
import { type ReactNode, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Button, ErrorText, Tap } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { L, LightFrame } from '@/features/learner/frame/LightFrame';
import { PAGE_TITLE } from '@/lib/fonts/type';
import type { IconName } from '@/lib/icons';

import { Choice } from '../Choice';
import {
  applyProblem,
  AVAILABILITY,
  type Centre,
  centreDistricts,
  type CentreFilters,
  type CentresPage,
  compareProblem,
  DISTANCES,
  FEES,
  NO_FILTERS,
  resultsYear,
  shownCentres,
  SORTS,
  type Trend,
} from './centres';

/** What the real page does when a control is pressed; the design build leaves them out. */
export interface CentresLive {
  onHome?: () => void;
  onExams?: () => void;
  onSave?: (centre: Centre, on: boolean) => void;
  onDetails?: (centre: Centre) => void;
  onCompare?: (centres: readonly Centre[]) => void;
  onApply?: (centre: Centre) => void;
  onNear?: (district: string) => void;
  onApplication?: (id: number) => void;
  applying?: boolean;
  /** Centres whose save is on its way. */
  saving?: number;
  error?: string;
}

interface Props {
  page: CentresPage;
  live?: CentresLive;
}

const SPARK = { width: 130, height: 40, pad: 5 };
const AVAILABLE_INK = { open: Maple.successText, full: Maple.warningText, closed: Maple.errorText } as const;
const TREND_INK = { up: Maple.successText, down: Maple.errorText, level: L.body } as const;
const TREND_ICON: Record<Trend['direction'], IconName> = { up: 'arrowUp', down: 'arrowDown', level: 'minus' };

/** The years' pass rates as a line with a dot on each. */
function Spark({ trend }: { trend: Trend }) {
  const { width, height, pad } = SPARK;
  const low = Math.min(...trend.rates);
  const range = Math.max(...trend.rates) - low || 1;
  const step = (width - pad * 2) / Math.max(trend.rates.length - 1, 1);
  const dots = trend.rates.map((r, i) => ({ x: pad + i * step, y: height - pad - ((r - low) / range) * (height - pad * 2) }));
  const line = dots.map((d, i) => `${i ? 'L' : 'M'}${d.x},${d.y}`).join(' ');
  const ink = TREND_INK[trend.direction];
  return (
    <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
      <Path d={`${line} L${dots[dots.length - 1].x},${height} L${pad},${height} Z`} fill={ink} opacity={0.08} />
      <Path d={line} stroke={ink} strokeWidth={1.5} fill="none" />
      {dots.map((d) => (
        <Circle key={d.x} cx={d.x} cy={d.y} r={2.5} fill={L.white} stroke={ink} strokeWidth={1.5} />
      ))}
    </Svg>
  );
}

function Fact({ icon, label, value, ink = L.navy, tick, phone }: { icon: IconName; label: string; value: string; ink?: string; tick?: boolean; phone?: boolean }) {
  return (
    <View style={[s.fact, phone && s.half]}>
      <View style={s.factIcon}>
        <Icon name={icon} size={20} color={L.ink} />
      </View>
      <View style={s.shrink}>
        <Text style={s.meta}>{label}</Text>
        <View style={[s.line, s.tight]}>
          {tick ? <Icon name="tick" size={14} color={ink} /> : null}
          <Text style={[s.small, s.bold, { color: ink }]}>{value}</Text>
        </View>
      </View>
    </View>
  );
}

function Results({ centre, exam, phone }: { centre: Centre; exam: string; phone?: boolean }) {
  const { trend } = centre;
  return (
    <View style={[s.results, phone && s.wrap]}>
      <View style={phone ? s.whole : s.resultsName}>
        <Text style={[s.small, s.bold]}>{exam} Results Trend</Text>
        <Text style={s.meta}>(School Pass Rate)</Text>
      </View>
      {trend ? (
        <>
          {trend.change ? (
            <View style={s.change}>
              <Text style={[s.changeText, { color: TREND_INK[trend.direction] }]}>{trend.change}</Text>
              <Text style={s.meta}>{trend.span}</Text>
            </View>
          ) : null}
          <View style={s.spark}>{trend.change ? <Spark trend={trend} /> : null}</View>
          <View style={s.latest}>
            <Text style={s.latestText}>{trend.latest}</Text>
            <Text style={s.meta}>{trend.year}</Text>
          </View>
        </>
      ) : (
        <Text style={[s.small, s.flex]}>No verified results yet.</Text>
      )}
    </View>
  );
}

function Card({ centre, exam, live, phone }: { centre: Centre; exam: string; live?: CentresLive; phone?: boolean }) {
  return (
    <View style={[s.panel, s.card]}>
      <View style={s.photo}>
        {centre.photo ? <Image source={centre.photo} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel={`${centre.name} campus`} /> : <Icon name="building" size={40} color={Maple.blueLine} />}
      </View>
      <View style={s.cardBody}>
        <View style={[s.cardHead, phone && s.cardHeadPhone]}>
          <View style={[s.line, !phone && s.flex]}>
            <Text style={[s.name, s.shrink]} accessibilityRole="header">
              {centre.name}
            </Text>
            <Icon name="verified" size={20} color={Maple.success} />
          </View>
          {centre.number ? (
            <View style={s.number}>
              <Text style={[s.meta, s.numberText]}>Centre No. {centre.number}</Text>
            </View>
          ) : null}
        </View>
        <View style={s.line}>
          <Icon name="pin" size={16} color={L.ink} />
          <Text style={s.small}>{centre.place}</Text>
        </View>
        <View style={[s.facts, phone && s.wrap]}>
          <Fact icon="chair" label="External Seats" value={centre.seats} phone={phone} />
          <Fact icon="wallet" label="Fees (External)" value={centre.fee} phone={phone} />
          <Fact icon="calendar" label="Availability" value={AVAILABILITY[centre.availability]} ink={AVAILABLE_INK[centre.availability]} tick={centre.availability === 'open'} phone={phone} />
        </View>
        <View style={s.line}>
          <Icon name="pin" size={18} color={L.ink} />
          <Text style={[s.small, s.shrink]}>
            <Text style={s.bold}>Sitting Venue: </Text>
            {centre.venue || 'The school has not named one yet'}
          </Text>
        </View>
        <Results centre={centre} exam={exam} phone={phone} />
        <View style={[s.cardActions, phone && s.wrap]}>
          <Button
            label={centre.saved ? 'Saved' : 'Save'}
            icon={centre.saved ? 'bookmarkOn' : 'bookmark'}
            variant="secondary"
            accessibilityHint={centre.saved ? `Removes ${centre.name} from your shortlist` : `Adds ${centre.name} to your shortlist`}
            disabled={live?.saving === centre.id}
            onPress={() => live?.onSave?.(centre, !centre.saved)}
          />
          <Button label="View Details" icon="arrowRight" accessibilityHint={`Opens ${centre.name}`} onPress={() => live?.onDetails?.(centre)} />
        </View>
      </View>
    </View>
  );
}

function Filters({ page, filters, onChange, live, phone }: Props & { filters: CentreFilters; onChange: (f: CentreFilters) => void; phone?: boolean }) {
  const icon = (name: IconName) => <Icon name={name} size={18} color={L.ink} />;
  const districts = [{ value: '', label: 'All Districts' }, ...centreDistricts(page.centres).map((d) => ({ value: d, label: d }))];
  // Distances need somewhere to be measured from; ask only once a choice depends on it.
  const measured = filters.distance !== 'any' || filters.sort === 'near';
  const asks = measured && !page.near;
  return (
    <View style={[s.panel, s.filters]}>
      <View style={phone ? s.gap : s.filterRow}>
        <Choice small phone={phone} label="District" lead={icon('pin')} value={filters.district} options={districts} onChange={(district) => onChange({ ...filters, district })} />
        <Choice small phone={phone} label="Distance" lead={icon('shareNodes')} value={filters.distance} options={DISTANCES} onChange={(distance) => onChange({ ...filters, distance })} />
        <Choice small phone={phone} label="Fees (External)" lead={icon('wallet')} value={filters.fees} options={FEES} onChange={(fees) => onChange({ ...filters, fees })} />
        <Choice
          small
          phone={phone}
          label="Availability"
          lead={icon('calendar')}
          value={filters.availability}
          options={[{ value: 'any', label: 'Any Availability' }, ...(['open', 'full', 'closed'] as const).map((a) => ({ value: a, label: AVAILABILITY[a] }))]}
          onChange={(availability) => onChange({ ...filters, availability })}
        />
        {phone ? null : <View style={s.divider} />}
        <Choice small phone={phone} label="Sort by" lead={icon('swap')} value={filters.sort} options={SORTS} onChange={(sort) => onChange({ ...filters, sort })} />
      </View>
      {measured ? (
        <View style={[s.from, phone && s.fromPhone]}>
          <View style={s.fromBox}>
            <Choice small phone label="Measure distance from" none="Choose your district" value={page.near || undefined} options={page.districts.map((d) => ({ value: d, label: d }))} onChange={(d) => live?.onNear?.(d)} />
          </View>
          <Text style={[s.small, s.shrink]}>{asks ? 'Choose a district to see how far each centre is.' : 'In a straight line, between the middle of each district.'}</Text>
        </View>
      ) : null}
    </View>
  );
}

function Check({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Tap role="checkbox" label={label} checked={on} onPress={onPress} style={s.checkTap}>
      <View style={[s.check, on && s.checkOn]}>{on ? <Icon name="tick" size={14} color={Maple.white} /> : null}</View>
    </Tap>
  );
}

function Moved({ trend }: { trend?: Trend }) {
  if (!trend?.change) return <Text style={s.td}>–</Text>;
  const ink = TREND_INK[trend.direction];
  return (
    <View style={s.line}>
      <Icon name={TREND_ICON[trend.direction]} size={16} color={ink} />
      <Text style={[s.td, s.bold, { color: ink }]}>{trend.change}</Text>
    </View>
  );
}

const rateIn = (c: Centre, year?: number) => (c.trend ? `${c.trend.latest}${c.trend.year === year ? '' : ` (${c.trend.year})`}` : '–');

function Table({ page, centres, chosen, onToggle, onAll, onMore }: { page: CentresPage; centres: readonly Centre[]; chosen: ReadonlySet<number>; onToggle: (id: number) => void; onAll: () => void; onMore: (c: Centre) => void }) {
  const year = resultsYear(centres);
  const all = centres.every((c) => chosen.has(c.id));
  const head = (text: string, style: object) => <Text style={[s.small, s.bold, style]}>{text}</Text>;
  return (
    <View style={s.table}>
      <View style={[s.tr, s.thead]}>
        <Check label="Choose every saved centre" on={all} onPress={onAll} />
        {head('Exam Centre', s.wide)}
        {head('Centre No.', s.cell)}
        {head('District', s.cell)}
        {head('External Seats', s.cell)}
        {head('Fees (External)', s.cell)}
        {head('Sitting Venue', s.wide)}
        {head(`${page.choice.exam} Pass Rate${year ? ` (${year})` : ''}`, s.cell)}
        {head('Trend (pts)', s.cell)}
        <View style={s.moreCell} />
      </View>
      {centres.map((c) => (
        <View key={c.id} style={[s.tr, s.topLine]}>
          <Check label={`Choose ${c.name}`} on={chosen.has(c.id)} onPress={() => onToggle(c.id)} />
          <View style={[s.line, s.wide]}>
            <Text style={[s.td, s.bold, s.shrink]}>{c.name}</Text>
            <Icon name="verified" size={16} color={Maple.success} />
          </View>
          <Text style={[s.td, s.cell]}>{c.number || '–'}</Text>
          <Text style={[s.td, s.cell]}>{c.district}</Text>
          <Text style={[s.td, s.cell]}>{c.seats}</Text>
          <Text style={[s.td, s.cell]}>{c.fee}</Text>
          <Text style={[s.td, s.wide]}>{c.hall || '–'}</Text>
          <Text style={[s.td, s.bold, s.cell]}>{rateIn(c, year)}</Text>
          <View style={s.cell}>
            <Moved trend={c.trend} />
          </View>
          <Tap label={`More for ${c.name}`} onPress={() => onMore(c)} style={s.moreCell} hoverStyle={s.hover}>
            <Icon name="more" size={20} color={L.ink} />
          </Tap>
        </View>
      ))}
    </View>
  );
}

/** The shortlist on a phone: each centre as a row of its own. */
function Rows({ centres, chosen, onToggle, onMore }: { centres: readonly Centre[]; chosen: ReadonlySet<number>; onToggle: (id: number) => void; onMore: (c: Centre) => void }) {
  return (
    <View style={s.table}>
      {centres.map((c, i) => (
        <View key={c.id} style={[s.tr, s.rowPhone, i > 0 && s.topLine]}>
          <Check label={`Choose ${c.name}`} on={chosen.has(c.id)} onPress={() => onToggle(c.id)} />
          <View style={s.flex}>
            <Text style={[s.td, s.bold]}>{c.name}</Text>
            <Text style={s.small}>{[c.number, c.district, `${c.seats} seats`].filter(Boolean).join(' · ')}</Text>
            <Text style={s.small}>{[c.fee, c.hall].filter(Boolean).join(' · ')}</Text>
            <View style={[s.line, s.wrap]}>
              <Text style={[s.small, s.bold]}>{c.trend ? `${c.trend.latest} (${c.trend.year})` : 'No verified results yet'}</Text>
              {c.trend?.change ? <Moved trend={c.trend} /> : null}
            </View>
          </View>
          <Tap label={`More for ${c.name}`} onPress={() => onMore(c)} style={s.moreCell} hoverStyle={s.hover}>
            <Icon name="more" size={20} color={L.ink} />
          </Tap>
        </View>
      ))}
    </View>
  );
}

function MoreSheet({ centre, live, onClose }: { centre: Centre | null; live?: CentresLive; onClose: () => void }) {
  const row = (icon: IconName, label: string, act: (c: Centre) => void) => (
    <Tap
      label={label}
      style={s.menuRow}
      hoverStyle={s.hover}
      onPress={() => {
        onClose();
        if (centre) act(centre);
      }}>
      <Icon name={icon} size={18} color={L.ink} />
      <Text style={s.td}>{label}</Text>
    </Tap>
  );
  return (
    <Sheet visible={centre !== null} title={centre?.name ?? ''} onClose={onClose}>
      {row('building', 'View details', (c) => live?.onDetails?.(c))}
      {row('trash', 'Remove from shortlist', (c) => live?.onSave?.(c, false))}
    </Sheet>
  );
}

function Shortlist({ page, live, phone }: Props & { phone?: boolean }) {
  const saved = page.centres.filter((c) => c.saved);
  // Everything saved starts chosen, as the design has it; only what the learner clears is kept.
  const [cleared, setCleared] = useState<ReadonlySet<number>>(new Set());
  const [more, setMore] = useState<Centre | null>(null);
  const picked = saved.filter((c) => !cleared.has(c.id));
  const chosen = new Set(picked.map((c) => c.id));
  const toggle = (id: number) => setCleared((was) => new Set(was.has(id) ? [...was].filter((x) => x !== id) : [...was, id]));
  const all = () => setCleared(picked.length === saved.length ? new Set(saved.map((c) => c.id)) : new Set());
  const noCompare = live && !live.onCompare ? '' : compareProblem(picked.length);
  const noApply = applyProblem(page, picked);
  const application = page.application;
  return (
    <View style={[s.panel, s.short]}>
      <View style={[s.shortHead, phone && s.stack]}>
        <View style={[s.line, s.flex]}>
          <Icon name="bookmark" size={28} color={L.ink} />
          <View style={s.shrink}>
            <Text style={s.name} accessibilityRole="header">
              Saved Shortlist ({saved.length} {saved.length === 1 ? 'Centre' : 'Centres'})
            </Text>
            <Text style={s.small}>Compare your saved exam centres side by side and proceed to apply.</Text>
          </View>
        </View>
        {saved.length > 0 ? (
          <View style={[s.line, phone && s.stack]}>
            {live && !live.onCompare ? null : <Button label="Compare" icon="balance" variant="secondary" block={phone} disabled={!!live && !!noCompare} onPress={() => live?.onCompare?.(picked)} />}
            <Button label="Apply to Selected" icon="arrowRight" block={phone} disabled={!!live && !!noApply} busy={live?.applying} busyLabel="Starting…" onPress={() => (picked[0] ? live?.onApply?.(picked[0]) : undefined)} />
          </View>
        ) : null}
      </View>
      {live?.error ? <ErrorText message={live.error} /> : null}
      {saved.length === 0 ? (
        <Text style={s.td}>Save a centre to keep it here, then compare your choices and apply.</Text>
      ) : (
        <>
          {phone ? <Rows centres={saved} chosen={chosen} onToggle={toggle} onMore={setMore} /> : <Table page={page} centres={saved} chosen={chosen} onToggle={toggle} onAll={all} onMore={setMore} />}
          {live && (noCompare || noApply) ? (
            <View style={[s.line, s.wrap]}>
              <Text style={s.small}>{[noCompare, noApply].filter(Boolean).join(' ')}</Text>
              {application ? (
                <Tap label="Open your application" onPress={() => live.onApplication?.(application.id)} hoverStyle={s.hover}>
                  <Text style={s.link}>Open your application</Text>
                </Tap>
              ) : null}
            </View>
          ) : null}
        </>
      )}
      <MoreSheet centre={more} live={live} onClose={() => setMore(null)} />
    </View>
  );
}

function Chip({ icon, label }: { icon: IconName; label: string }) {
  return (
    <View style={s.chip}>
      <Icon name={icon} size={20} color={L.ink} />
      <Text style={s.chipText}>{label}</Text>
    </View>
  );
}

function Head({ page, live, phone }: Props & { phone?: boolean }) {
  const { choice, sitting } = page;
  return (
    <>
      <View>
        <View style={s.crumbs}>
          <Tap label="Home" onPress={() => live?.onHome?.()} hoverStyle={s.hover}>
            <Icon name="home" size={18} color={L.ink} />
          </Tap>
          <Icon name="chevronRight" size={14} color={L.muted} />
          <Tap label="National exam registration" onPress={() => live?.onExams?.()} hoverStyle={s.hover}>
            <Text style={s.small}>Exam Centres</Text>
          </Tap>
          <Icon name="chevronRight" size={14} color={L.muted} />
          <Text style={s.small}>Discover</Text>
        </View>
        <Text style={[s.title, phone && s.titlePhone]} {...PAGE_TITLE}>
          Discover Exam Centres
        </Text>
        <Text style={s.body}>
          Find and compare {sitting} external exam centres across {choice.country}. Check seats, fees, venues and past results to choose the best fit.
        </Text>
      </View>
      <View style={[s.panel, s.sitting]}>
        <View style={[s.line, s.wrap, s.shrink]}>
          <Chip icon="pin" label={choice.country} />
          <Chip icon="layers" label={choice.board} />
          <Chip icon="cap" label={choice.year ? `${choice.exam} ${choice.year}` : choice.exam} />
        </View>
        <View style={s.tag}>
          <Icon name="verified" size={20} color={Maple.success} />
          <Text style={[s.small, s.shrink]}>{sitting} External Exam Centres</Text>
        </View>
      </View>
    </>
  );
}

function Frame({ phone, children }: { phone?: boolean; children: ReactNode }) {
  if (!phone)
    return (
      <LightFrame>
        <View style={s.page}>{children}</View>
      </LightFrame>
    );
  return (
    <ScrollView style={s.root} contentContainerStyle={[s.page, s.phone]}>
      {children}
    </ScrollView>
  );
}

function CentresPageView({ page, live, phone }: Props & { phone?: boolean }) {
  const [filters, setFilters] = useState(NO_FILTERS);
  const shown = shownCentres(page.centres, filters);
  return (
    <Frame phone={phone}>
      <Head page={page} live={live} phone={phone} />
      <Filters page={page} live={live} phone={phone} filters={filters} onChange={setFilters} />
      {shown.length === 0 ? (
        <View style={[s.panel, s.none]}>
          <Text style={s.td}>{page.centres.length ? 'No centre fits these filters.' : `No verified centre is taking external candidates for ${page.choice.exam} ${page.choice.year ?? ''} yet.`}</Text>
          {page.centres.length ? <Button label="Clear filters" variant="secondary" onPress={() => setFilters(NO_FILTERS)} /> : null}
        </View>
      ) : (
        <View style={phone ? s.gap : s.cards}>
          {shown.map((c) => (
            <View key={c.id} style={phone ? undefined : s.cardCell}>
              <Card centre={c} exam={page.choice.exam} live={live} phone={phone} />
            </View>
          ))}
        </View>
      )}
      <Shortlist page={page} live={live} phone={phone} />
    </Frame>
  );
}

export const CentresDesk = (props: Props) => <CentresPageView {...props} />;
export const CentresPhone = (props: Props) => <CentresPageView {...props} phone />;

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: L.canvas },
  phone: { padding: Space.md },
  page: { gap: Space.md, marginBottom: Space.lg },
  gap: { gap: Space.md },
  flex: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  bold: { fontWeight: '700' },
  wrap: { flexWrap: 'wrap' },
  stack: { flexDirection: 'column', alignItems: 'stretch' },
  hover: { backgroundColor: Maple.blueSelected },
  line: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  tight: { gap: Space.xs },
  topLine: { borderTopWidth: 1, borderTopColor: Maple.border },
  panel: { backgroundColor: L.white, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.panel },
  crumbs: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, marginBottom: Space.xs },
  title: { ...TypeScale.displayTitle, color: L.navy },
  titlePhone: { ...TypeScale.pageTitle },
  name: { ...TypeScale.sectionTitle, color: L.navy },
  body: { ...TypeScale.body, color: L.body },
  small: { ...TypeScale.bodySecondary, color: L.navy },
  meta: { ...TypeScale.meta, color: L.body },
  td: { ...TypeScale.bodySecondary, color: L.navy },
  link: { ...TypeScale.label, fontWeight: '700', color: Maple.blueText },
  sitting: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Space.md, padding: Space.md },
  chip: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, backgroundColor: Maple.blueSoft, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control, paddingHorizontal: Space.md, paddingVertical: Space.xs },
  chipText: { ...TypeScale.cardTitle, fontWeight: '700', color: L.navy },
  tag: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, backgroundColor: Maple.successSoft, borderRadius: Radii.control, paddingHorizontal: Space.md, paddingVertical: Space.sm },
  filters: { padding: Space.md, gap: Space.md },
  filterRow: { flexDirection: 'row', alignItems: 'flex-end', gap: Space.md },
  divider: { width: 1, height: 64, backgroundColor: Maple.borderStrong },
  from: { flexDirection: 'row', alignItems: 'flex-end', gap: Space.md },
  fromPhone: { flexDirection: 'column', alignItems: 'stretch' },
  fromBox: { minWidth: 260 },
  none: { padding: Space.lg, gap: Space.md, alignItems: 'flex-start' },
  cards: { flexDirection: 'row', flexWrap: 'wrap', margin: -Space.sm },
  cardCell: { width: '33.333%', padding: Space.sm },
  card: { flex: 1, overflow: 'hidden' },
  photo: { height: 152, backgroundColor: Maple.blueSoft, alignItems: 'center', justifyContent: 'center' },
  cardBody: { padding: Space.md, gap: Space.sm, flex: 1 },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Space.sm },
  number: { backgroundColor: Maple.blueSoft, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control, paddingHorizontal: Space.sm, paddingVertical: 3 },
  numberText: { color: L.navy, fontWeight: '600' },
  cardHeadPhone: { flexDirection: 'column' },
  facts: { flexDirection: 'row', justifyContent: 'space-between', rowGap: Space.sm },
  fact: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, flexShrink: 1 },
  half: { width: '50%' },
  whole: { width: '100%' },
  factIcon: { width: 32, height: 32, borderRadius: Radii.control, backgroundColor: Maple.blueSoft, alignItems: 'center', justifyContent: 'center' },
  results: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingBottom: Space.sm, borderBottomWidth: 1, borderBottomColor: Maple.border, marginTop: 'auto' },
  resultsName: { flexShrink: 1 },
  change: { alignItems: 'center' },
  changeText: { ...TypeScale.cardTitle, fontWeight: '700' },
  spark: { flex: 1, minWidth: 40 },
  latest: { backgroundColor: Maple.successSoft, borderRadius: Radii.control, paddingHorizontal: Space.sm, paddingVertical: Space.xs, alignItems: 'center' },
  latestText: { ...TypeScale.cardTitle, fontWeight: '700', color: Maple.successText },
  cardActions: { flexDirection: 'row', justifyContent: 'space-between', gap: Space.sm },
  short: { padding: Space.md, gap: Space.md },
  shortHead: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  table: { borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control, overflow: 'hidden' },
  tr: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingRight: Space.sm, minHeight: 44 },
  thead: { backgroundColor: Maple.blueSoft },
  rowPhone: { alignItems: 'flex-start', paddingVertical: Space.sm },
  wide: { flex: 1.8, minWidth: 0 },
  cell: { flex: 1, minWidth: 0 },
  checkTap: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  check: { width: 20, height: 20, borderRadius: 4, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: L.white, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: Maple.blue, borderColor: Maple.blue },
  moreCell: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control },
  menuRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingHorizontal: Space.md, borderRadius: Radii.control },
});
