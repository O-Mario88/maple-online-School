/**
 * Maple Command › Centre verification (Edwin's School Connect mockup 19, approved 19 Dec 2026): the centres, yearly
 * results and public profiles schools have sent, one at a time beside its evidence and history, to approve or send back.
 */
import { type Href, router } from 'expo-router';
import { type ReactNode, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, EmptyState, Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { CommandDesk, type CmdMe, CommandPhone } from '@/features/command/kit/CommandFrame';
import { Card } from '@/features/portal/PortalParts';
import type { Saved } from '@/features/school/exams/form';
import { PAGE_TITLE } from '@/lib/fonts/type';

import { adaptVerification, type Certificate, type Change, type Correction, type Item, pickAt, type Picked, type Row, type Step, type Tab, type VerificationInput } from './centreVerification';
import { Badge, EvidenceCard, type EvidenceLive } from './EvidenceCard';
import { ApproveSheet, CheckSheet, CorrectionSheet } from './VerificationSheets';

export const VERIFICATION_TITLE = 'Centre verification';
const SUBTITLE = 'Moderate UNEB centre verification applications from schools. Review evidence, confirm details, and approve or request correction.';
const SEARCH = 'Search teachers, schools, applications, or reference numbers...';
const FIRST: Picked = { id: 0, at: 0 };
const SAVED: Saved = Promise.resolve('');

export interface VerificationLive {
  evidence: EvidenceLive;
  check: (item: Item, c: Certificate) => Saved;
  approve: (item: Item) => Saved;
  sendBack: (item: Item, c: Correction) => Saved;
}

/** The page's frame and heading, which stay while its data loads. */
export function VerificationFrame({ me, phone, children }: { me: CmdMe; phone?: boolean; children: ReactNode }) {
  const head = (
    <View style={s.head}>
      <Text style={[s.pageTitle, phone && s.pageTitlePhone]} {...PAGE_TITLE}>
        {phone ? VERIFICATION_TITLE : `Maple Command · ${VERIFICATION_TITLE}`}
      </Text>
      <Text style={s.subtitle}>{SUBTITLE}</Text>
    </View>
  );
  if (phone)
    return (
      <CommandPhone me={me}>
        {head}
        {children}
      </CommandPhone>
    );
  return (
    <CommandDesk me={me} search={SEARCH} active="Trust & Safety">
      <View style={s.crumbs}>
        <Tap label="Home" onPress={() => router.push('/' as Href)} style={s.crumb} hoverStyle={s.hover}>
          <Icon name="home" size={18} color={Maple.navy} />
          <Text style={s.small}>Maple Online School</Text>
        </Tap>
        <Icon name="chevronRight" size={14} color={Maple.muted} />
        <Text style={s.small}>Maple Command</Text>
        <Icon name="chevronRight" size={14} color={Maple.muted} />
        <Text style={s.strong}>{VERIFICATION_TITLE}</Text>
      </View>
      {head}
      {children}
    </CommandDesk>
  );
}

type Page = ReturnType<typeof adaptVerification>;

function Tabs({ page, tab, onTab, phone, right }: { page: Page; tab: Tab; onTab: (t: Tab) => void; phone?: boolean; right?: ReactNode }) {
  return (
    <Card style={[s.tabs, phone && s.tabsPhone]}>
      <View style={s.tabList} accessibilityRole="tablist">
        {page.tabs.map((t) => {
          const on = t.key === tab;
          return (
            <Tap key={t.key} role="tab" label={t.label} selected={on} onPress={() => onTab(t.key)} style={[s.tab, phone && s.tabPhone, on && s.tabOn]} hoverStyle={s.hover}>
              {phone ? null : <Icon name={t.icon} size={24} color={Maple.navy} />}
              <Text style={[phone ? s.tabTextPhone : s.tabText, on && s.tabTextOn]}>{t.label}</Text>
            </Tap>
          );
        })}
      </View>
      {right}
    </Card>
  );
}

/** Steps through what waits, the longest waiting first. */
function Pager({ at, count, onAt }: { at: number; count: number; onAt: (at: number) => void }) {
  return (
    <View style={s.pager}>
      <Tap label="Previous application" disabled={at === 0} onPress={() => onAt(at - 1)} style={[s.pagerTap, at === 0 && s.off]} hoverStyle={s.hover}>
        <Icon name="chevronLeft" size={18} color={Maple.navy} />
      </Tap>
      <Text style={s.strong}>{`${at + 1} of ${count}`}</Text>
      <Tap label="Next application" disabled={at >= count - 1} onPress={() => onAt(at + 1)} style={[s.pagerTap, at >= count - 1 && s.off]} hoverStyle={s.hover}>
        <Icon name="chevronRight" size={18} color={Maple.navy} />
      </Tap>
    </View>
  );
}

function Rows({ rows, phone, short }: { rows: readonly Row[]; phone?: boolean; short?: boolean }) {
  return (
    <View style={phone ? undefined : s.fill}>
      {rows.map((r, i) => (
        <View key={r.label} style={[s.row, i > 0 && s.line]}>
          <Text style={[s.small, s.rowLabel, (short || phone) && s.rowLabelShort]}>{r.label}</Text>
          <View style={s.rowValue}>
            {r.lines.map((l) => (
              <View key={l.text} style={s.value}>
                {l.icon ? <Icon name={l.icon} size={18} color={Maple.body} /> : null}
                <Text style={[r.checked ? s.strong : s.cell, s.shrink]}>{l.text}</Text>
                {r.checked ? (
                  <View style={s.tick} accessible accessibilityLabel="Checked by Maple">
                    <Icon name="tick" size={14} color={Maple.successText} />
                  </View>
                ) : null}
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

function Changes({ list }: { list: readonly Change[] }) {
  return (
    <View>
      {list.map((c, i) => (
        <View key={c.label} style={[s.change, i > 0 && s.line]}>
          <Text style={s.strong}>{c.label}</Text>
          {c.was ? <Text style={s.small}>{`Now: ${c.was}`}</Text> : null}
          <Text style={s.cell}>{c.now}</Text>
        </View>
      ))}
    </View>
  );
}

function Application({ x, phone }: { x: Item; phone?: boolean }) {
  return (
    <Card style={s.card}>
      <View style={s.top}>
        <View style={s.iconTile}>
          <Icon name="doc" size={phone ? 24 : 30} color={Maple.navy} />
        </View>
        <View style={s.fill}>
          <Text style={s.title} accessibilityRole="header">
            {x.title}
          </Text>
          <Text style={s.small}>{x.subtitle}</Text>
        </View>
        <Badge {...x.status} />
      </View>
      <View style={[s.inside, phone && s.insidePhone]}>
        <View style={s.who}>
          <Text style={[s.school, phone && s.schoolPhone]}>{x.school}</Text>
          {x.chip ? (
            <View style={s.chip}>
              <Text style={s.chipText}>{x.chip}</Text>
            </View>
          ) : null}
        </View>
        <View style={[s.facts, phone && s.factsPhone]}>
          {x.facts.map((f) => (
            <View key={f.text} style={s.value}>
              <Icon name={f.icon} size={20} color={Maple.body} />
              <Text style={[s.cell, s.shrink]}>{f.text}</Text>
            </View>
          ))}
        </View>
        {x.boxes.map((b) => (
          <View key={b.value} style={s.box}>
            <View style={s.iconTile}>
              <Icon name={b.icon} size={24} color={Maple.navy} />
            </View>
            <View style={s.boxText}>
              <Text style={s.small}>{b.label}</Text>
              <Text style={s.boxValue}>{b.value}</Text>
              {b.pill && phone ? <Badge {...b.pill} /> : null}
            </View>
            {b.pill && !phone ? <Badge {...b.pill} /> : null}
          </View>
        ))}
        <View style={[s.columns, phone && s.columnsPhone]}>
          <Rows rows={x.columns[0]} phone={phone} />
          <View style={phone ? s.line : s.rule} />
          <Rows rows={x.columns[1]} phone={phone} short />
        </View>
        <View style={s.about}>
          <View style={s.aboutHead}>
            <Icon name="doc" size={20} color={Maple.navy} />
            <Text style={s.title}>{x.about.title}</Text>
          </View>
          <View style={s.aboutBody}>{x.changes ? <Changes list={x.changes} /> : <Text style={s.cell}>{x.about.text}</Text>}</View>
        </View>
      </View>
    </Card>
  );
}

const DOT = { done: { icon: 'tick', fill: Maple.success }, back: { icon: 'edit', fill: Maple.warning } } as const;

function History({ steps }: { steps: readonly Step[] }) {
  return (
    <Card style={s.card}>
      <View style={s.cardHead}>
        <Icon name="clock" size={24} color={Maple.navy} />
        <Text style={s.title} accessibilityRole="header">
          Review history
        </Text>
      </View>
      <View style={s.history}>
        {steps.map((x, i) => (
          <View key={x.title} style={s.step}>
            <View style={s.rail}>
              {x.state === 'now' ? (
                <View style={[s.dot, s.dotNow]} />
              ) : (
                <View style={[s.dot, { backgroundColor: DOT[x.state].fill }]}>
                  <Icon name={DOT[x.state].icon} size={14} color={Maple.white} />
                </View>
              )}
              {i < steps.length - 1 ? <View style={s.thread} /> : null}
            </View>
            <View style={[s.fill, i < steps.length - 1 && s.stepText]}>
              <Text style={s.strong}>{x.title}</Text>
              <Text style={s.small}>{x.line}</Text>
            </View>
          </View>
        ))}
      </View>
    </Card>
  );
}

interface PageProps {
  me: CmdMe;
  input: VerificationInput;
  live?: VerificationLive;
  phone?: boolean;
}

/** The open form and the application it was opened for, which it keeps however the page moves on. */
interface Open {
  what: 'check' | 'approve' | 'correct';
  item: Item;
}

function Body({ me, input, live, phone }: PageProps) {
  const [tab, setTab] = useState<Tab>('centres');
  const [picked, setPicked] = useState<Picked>(FIRST);
  const [open, setOpen] = useState<Open | null>(null);
  const page = useMemo(() => adaptVerification(input), [input]);
  const list = page.lists[tab];
  const at = pickAt(list, picked);
  const x = at < 0 ? undefined : list[at];
  const close = () => setOpen(null);
  const pager = x ? <Pager at={at} count={page.counts[tab]} onAt={(next) => list[next] && setPicked({ id: list[next].id, at: next })} /> : null;
  // Remembering where the item stood lets the next one take its place once it is decided.
  const act = (what: Open['what']) => {
    if (!x) return;
    setPicked({ id: x.id, at });
    setOpen({ what, item: x });
  };
  const side = x ? (
    <>
      <EvidenceCard key={`${x.tab} ${x.id}`} list={x.evidence} live={live?.evidence} phone={phone} />
      <History steps={x.steps} />
      <View style={[s.actions, phone && s.stack]}>
        <View style={phone ? undefined : s.fill}>
          <Button label="Request correction" icon="edit" variant="secondary" size="large" block onPress={() => act('correct')} />
        </View>
        <View style={phone ? undefined : s.fill}>
          <Button label={x.primary.label} icon="tick" size="large" block onPress={() => act(x.primary.act)} />
        </View>
      </View>
    </>
  ) : null;
  return (
    <VerificationFrame me={me} phone={phone}>
      <Tabs
        page={page}
        tab={tab}
        phone={phone}
        right={phone ? null : pager}
        onTab={(t) => {
          setTab(t);
          setPicked(FIRST);
        }}
      />
      {phone ? pager : null}
      {x ? (
        <View style={[s.main, phone && s.stack]}>
          <View style={phone ? undefined : s.left}>
            <Application x={x} phone={phone} />
          </View>
          <View style={[s.side, phone ? undefined : s.right]}>{side}</View>
        </View>
      ) : (
        <EmptyState icon="verified" title="All caught up" body={page.tabs.find((t) => t.key === tab)?.none ?? ''} />
      )}
      {open?.what === 'check' ? <CheckSheet item={open.item} onSave={(c) => live?.check(open.item, c) ?? SAVED} onClose={close} /> : null}
      {open?.what === 'approve' ? <ApproveSheet item={open.item} onSave={() => live?.approve(open.item) ?? SAVED} onClose={close} /> : null}
      {open?.what === 'correct' ? <CorrectionSheet item={open.item} onSave={(c) => live?.sendBack(open.item, c) ?? SAVED} onClose={close} /> : null}
    </VerificationFrame>
  );
}

interface Command {
  me: CmdMe;
  centreVerification: VerificationInput;
}

export function CentreVerificationDesk({ c, live }: { c: Command; live?: VerificationLive }) {
  return <Body me={c.me} input={c.centreVerification} live={live} />;
}

export function CentreVerificationPhone({ c, live }: { c: Command; live?: VerificationLive }) {
  return <Body me={c.me} input={c.centreVerification} live={live} phone />;
}

const TILE = 52;
const DOT_SIZE = 24;
const LABEL_WIDTH = 156;
const SHORT_LABEL_WIDTH = 108;

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  stack: { flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'stretch' },
  off: { opacity: 0.4 },
  hover: { backgroundColor: Maple.blueSoft },
  line: { borderTopWidth: 1, borderTopColor: Maple.border },
  small: { ...TypeScale.bodySecondary, color: Maple.body },
  cell: { ...TypeScale.bodySecondary, color: Maple.navy },
  strong: { ...TypeScale.button, color: Maple.navy },
  title: { ...TypeScale.cardTitle, color: Maple.navy },
  crumbs: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  crumb: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 32 },
  head: { gap: Space.xxs },
  pageTitle: { ...TypeScale.displayTitlePhone, color: Maple.navy },
  pageTitlePhone: { ...TypeScale.pageTitle },
  subtitle: { ...TypeScale.body, color: Maple.body },
  tabs: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', overflow: 'hidden', padding: 0, paddingHorizontal: Space.xs },
  tabsPhone: { paddingHorizontal: 0 },
  tabList: { flexDirection: 'row', flexShrink: 1 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 60, paddingHorizontal: Space.xl, borderBottomWidth: 3, borderBottomColor: Maple.white },
  tabPhone: { minHeight: 48, paddingHorizontal: Space.sm, flexShrink: 1 },
  tabOn: { borderBottomColor: Maple.navy },
  tabText: { ...TypeScale.lead, color: Maple.navy },
  tabTextPhone: { ...TypeScale.label, color: Maple.navy },
  tabTextOn: { fontWeight: '700' },
  pager: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  pagerTap: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border },
  main: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.lg },
  left: { flex: 60, minWidth: 0 },
  right: { flex: 40, minWidth: 0 },
  side: { gap: Space.md },
  card: { padding: 0 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 52, paddingHorizontal: Space.lg, borderBottomWidth: 1, borderBottomColor: Maple.border },
  top: { flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.md, borderBottomWidth: 1, borderBottomColor: Maple.border },
  iconTile: { width: TILE, height: TILE, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSelected },
  inside: { padding: Space.lg, gap: Space.md },
  insidePhone: { padding: Space.md },
  who: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.sm },
  school: { ...TypeScale.displayTitlePhone, color: Maple.navy, flexShrink: 1 },
  schoolPhone: { ...TypeScale.sectionTitle },
  chip: { paddingHorizontal: Space.sm, paddingVertical: Space.xxs, borderRadius: Radii.control, backgroundColor: Maple.blueSelected },
  chipText: { ...TypeScale.sectionTitle, color: Maple.navy },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xxl, rowGap: Space.xs },
  factsPhone: { flexDirection: 'column', flexWrap: 'nowrap', gap: Space.xs },
  value: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  box: { flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.md, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.card, backgroundColor: Maple.blueSoft },
  boxText: { flex: 1, minWidth: 0, gap: Space.xxs },
  boxValue: { ...TypeScale.cardTitle, color: Maple.navy },
  columns: { flexDirection: 'row', gap: Space.lg },
  columnsPhone: { flexDirection: 'column', gap: 0 },
  rule: { width: 1, backgroundColor: Maple.border },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm, minHeight: 44, paddingVertical: Space.sm },
  rowLabel: { width: LABEL_WIDTH, flexShrink: 0 },
  rowLabelShort: { width: SHORT_LABEL_WIDTH },
  rowValue: { flex: 1, minWidth: 0, gap: Space.xxs },
  tick: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.pill, backgroundColor: Maple.successSoft },
  about: { borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.card, overflow: 'hidden' },
  aboutHead: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingHorizontal: Space.md, minHeight: 44, backgroundColor: Maple.blueSoft, borderBottomWidth: 1, borderBottomColor: Maple.border },
  aboutBody: { paddingHorizontal: Space.md, paddingVertical: Space.sm },
  change: { gap: Space.xxs, paddingVertical: Space.sm },
  history: { padding: Space.lg, paddingTop: Space.md },
  step: { flexDirection: 'row', gap: Space.md },
  rail: { alignItems: 'center' },
  dot: { width: DOT_SIZE, height: DOT_SIZE, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.pill },
  dotNow: { borderWidth: 2, borderColor: Maple.borderStrong, backgroundColor: Maple.white },
  thread: { flex: 1, width: 2, backgroundColor: Maple.border },
  stepText: { paddingBottom: Space.md },
  actions: { flexDirection: 'row', gap: Space.md },
});
