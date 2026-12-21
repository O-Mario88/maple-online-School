/**
 * Step 1 of the exam application, Centre (Edwin's School Connect mockup 06, approved 19 Dec 2026): the country and
 * board, the selected examination, the registration centre and the venue the candidate sits at, a plan of where they
 * are, the fee breakdown and Continue. The design build draws the sample; the real page passes the learner's
 * application and the controls' actions (LiveExamApply).
 */
import { useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, ErrorText, Tap } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { L } from '@/features/learner/frame/LightFrame';
import type { IconName } from '@/lib/icons';

import { UgandaFlag } from '../UgandaFlag';
import { ApplyDesk, ApplyPhone } from './ApplyFrame';
import type { ApplyStep } from './applySteps';
import { type CentreCard, type CentreStepData, venuePlan } from './centreStep';

/** What the real page does when a control is pressed; the design build leaves them out. */
export interface CentreStepLive {
  onContinue?: (sittingId: number | null) => Promise<void> | void;
  onStep?: (step: ApplyStep) => void;
  /** The furthest step the draft has reached, so the stepper opens the ones before it. */
  reached?: ApplyStep;
  onExams?: () => void;
  busy?: boolean;
  error?: string;
}

interface Props {
  page: CentreStepData;
  live?: CentreStepLive;
}

const PLAN_HEIGHT = 220;
const PLAN_PAD = 56;
/** Below this width a venue's label is its board code alone; the card's title names the venues. */
const ROOMY_PLAN = 560;
/** A venue label's widest is half the plan, less its pin, and never narrower than this. */
const CALLOUT_GAP = 32;
const CALLOUT_MIN = 120;
/** Room beyond the bar's end for its distance label. */
const SCALE_LABEL_ROOM = 24;

function BoardPicker({ page, phone }: Props & { phone?: boolean }) {
  const current = page.boards.find((b) => b.current) ?? page.boards[0];
  const [open, setOpen] = useState(!phone);
  return (
    <View style={[s.boardCol, phone && s.full]}>
      <Text style={s.fieldLabel}>
        Country & Board <Text style={s.required}>*</Text>
      </Text>
      <Tap label={`Country and board: ${current?.label ?? 'None open'}`} onPress={() => setOpen(!open)} style={s.select} hoverStyle={s.hover}>
        <View style={s.selectValue}>
          {current?.flag === 'uganda' ? <UgandaFlag /> : null}
          <Text style={s.selectText}>{current?.label ?? 'None open'}</Text>
        </View>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={20} color={L.ink} />
      </Tap>
      {open ? (
        <View style={s.boardList} accessibilityRole="radiogroup">
          {page.boards.map((b) => (
            <View key={b.key} style={[s.boardRow, b.current && s.boardRowOn]} accessibilityRole="radio" accessibilityState={{ checked: b.current }}>
              {b.flag === 'uganda' ? <UgandaFlag /> : null}
              <View style={s.flex}>
                <Text style={s.boardName}>{b.label}</Text>
                <Text style={s.small}>{b.boardName}</Text>
              </View>
              <View style={s.badge}>
                <Text style={s.badgeText}>{b.sittings}</Text>
              </View>
              {b.current ? <Icon name="check" size={20} color={Maple.successText} /> : <View style={s.checkSpace} />}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function SelectedExam({ page }: Props) {
  return (
    <>
      <Text style={s.fieldLabel}>Selected Exam</Text>
      <View style={s.selected}>
        <View style={s.tick}>
          <Icon name="check" size={16} color={Maple.white} />
        </View>
        <View style={s.flex}>
          <Text style={s.selectedTitle}>{page.exam.title}</Text>
          <Text style={s.body}>{page.exam.board}</Text>
        </View>
        <View style={s.greenBadge}>
          <Text style={s.greenBadgeText}>{page.exam.badge}</Text>
        </View>
      </View>
    </>
  );
}

function Slots({ open }: { open: boolean }) {
  return (
    <View style={[s.slots, !open && s.slotsFull]}>
      {open ? <Icon name="check" size={14} color={Maple.successText} /> : null}
      <Text style={[s.slotsText, !open && s.slotsTextFull]}>{open ? 'Slots available' : 'No places left'}</Text>
    </View>
  );
}

interface CentreBoxProps {
  icon: IconName;
  title: string;
  card: CentreCard;
  board: string;
  open: boolean;
  phone?: boolean;
  onChange?: () => void;
}

function CentreBox({ icon, title, card, board, open, phone, onChange }: CentreBoxProps) {
  return (
    <View style={[s.centre, phone && s.full]}>
      <View style={s.centreHead}>
        <Icon name={icon} size={24} color={L.ink} />
        <View style={s.flex}>
          <Text style={s.centreKind}>{title}</Text>
          <Text style={s.centreName}>{card.name}</Text>
          {card.number ? (
            <View style={s.numberRow}>
              <Text style={s.body}>{board} centre number:</Text>
              <View style={s.numberBadge}>
                <Text style={s.numberText}>{card.number}</Text>
              </View>
            </View>
          ) : null}
        </View>
        {onChange ? (
          <Tap label={`Change ${title.toLowerCase()}`} onPress={onChange} style={s.change} hoverStyle={s.hover}>
            <Text style={s.changeText}>Change</Text>
          </Tap>
        ) : null}
      </View>
      <View style={s.centreRow}>
        <Icon name="pin" size={18} color={L.body} />
        <Text style={s.centreLabel}>Address</Text>
        <Text style={[s.body, s.flex]}>{[card.hall, card.address].filter(Boolean).join(', ') || 'Not recorded yet'}</Text>
      </View>
      <View style={s.centreRow}>
        <Icon name="people" size={18} color={L.body} />
        <Text style={s.centreLabel}>Capacity</Text>
        <View style={s.capacity}>
          <Text style={s.body}>{card.capacity}</Text>
          <Slots open={open} />
        </View>
      </View>
    </View>
  );
}

/** Where the venues are: placed by their stored coordinates, north up, with a true scale bar. */
function Plan({ page, phone }: Props & { phone?: boolean }) {
  const [width, setWidth] = useState(0);
  const plan = venuePlan(page.mapVenues, { width, height: PLAN_HEIGHT, pad: PLAN_PAD });
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));
  return (
    <View style={[s.card, s.planCard, phone && s.full]}>
      <View style={s.cardHead}>
        <Icon name="pin" size={22} color={L.ink} />
        <Text style={s.cardTitle}>
          Centre location <Text style={s.cardTitleLight}>({page.mapTitle})</Text>
        </Text>
      </View>
      <View style={s.plan} onLayout={onLayout} accessibilityLabel={`Plan of ${page.mapTitle}`}>
        {width > 0 && plan.points.length === 0 ? <Text style={[s.small, s.planEmpty]}>{"Maple hasn't recorded where these venues are yet."}</Text> : null}
        {width > 0
          ? plan.points.map((p) => {
              const v = page.mapVenues.find((x) => x.id === p.id);
              // A venue right of centre has its label on its left, so the label stays inside the plan.
              const flip = p.x > width / 2;
              const at = flip ? { right: width - p.x - 12, flexDirection: 'row-reverse' as const } : { left: p.x - 12 };
              return (
                <View key={p.id} style={[s.pin, at, { top: p.y - 12 }]}>
                  <View style={s.marker}>
                    <View style={s.markerDot} />
                  </View>
                  <View style={[s.callout, { maxWidth: Math.max(width / 2 - CALLOUT_GAP, CALLOUT_MIN) }]}>
                    {width >= ROOMY_PLAN ? <Text style={s.calloutName}>{v?.name}</Text> : null}
                    <Text style={width >= ROOMY_PLAN ? s.small : s.calloutName}>{width >= ROOMY_PLAN ? `(${v?.code})` : v?.code}</Text>
                  </View>
                </View>
              );
            })
          : null}
        <Text style={s.north} accessibilityLabel="North is up">
          N ↑
        </Text>
        {plan.scale.metres > 0 ? (
          <View style={s.scale} accessibilityLabel={`Scale: ${plan.scale.label}`}>
            <View style={[s.scaleLabels, { width: plan.scale.pixels + SCALE_LABEL_ROOM }]}>
              <Text style={s.scaleText}>0</Text>
              <Text style={s.scaleText}>{plan.scale.label}</Text>
            </View>
            <View style={[s.scaleBar, { width: plan.scale.pixels }]}>
              <View style={s.scaleTick} />
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

function Fees({ page, phone }: Props & { phone?: boolean }) {
  return (
    <View style={[s.card, s.feeCard, phone && s.full]}>
      <View style={s.cardHead}>
        <Icon name="layers" size={22} color={L.ink} />
        <Text style={s.cardTitle}>{page.fees.title}</Text>
      </View>
      {page.fees.lines.map((l) => (
        <View key={l.label} style={s.feeRow}>
          <Text style={s.feeLabel}>{l.label}</Text>
          <Text style={s.feeAmount}>{l.amount}</Text>
        </View>
      ))}
      <View style={s.totalRow}>
        <Text style={s.totalLabel}>Total payable</Text>
        <View style={s.total}>
          <Text style={s.totalText}>{page.fees.total}</Text>
        </View>
      </View>
    </View>
  );
}

function Body({ page, live, phone }: Props & { phone?: boolean }) {
  const [sittingId, setSitting] = useState(page.sittingId);
  const [choosing, setChoosing] = useState(false);
  const sitting = page.venues.find((v) => v.id === sittingId);
  const board = page.boards.find((b) => b.current)?.label.split(' — ')[1] ?? '';
  const canChange = page.editable && page.venues.length > 1;
  const shown = page.allVenues.filter((v) => v.kind === 'main' || v.id === sittingId);
  return (
    <View style={[s.card, s.step, phone && s.stepPhone]}>
      <View style={s.stepHead}>
        <Icon name="building" size={30} color={L.ink} />
        <Text style={[s.stepTitle, phone && s.stepTitlePhone]}>Centre</Text>
      </View>
      <Text style={s.lead}>Select the exam country and board, then choose your registration and exam sitting centres.</Text>
      <View style={[s.top, phone && s.column]}>
        <BoardPicker page={page} phone={phone} />
        <View style={[s.right, phone && s.full]}>
          <SelectedExam page={page} />
          <View style={[s.centres, phone && s.column]}>
            <CentreBox icon="doc" title="Registration centre" card={page.registration} board={board} open={page.placesOpen} phone={phone} />
            {sitting ? (
              <CentreBox icon="cap" title="Exam sitting centre" card={sitting.card} board={board} open={page.placesOpen} phone={phone} onChange={canChange ? () => setChoosing(true) : undefined} />
            ) : null}
          </View>
        </View>
      </View>
      <View style={[s.bottom, phone && s.column]}>
        <Plan page={{ ...page, mapVenues: shown, mapTitle: shown.map((v) => v.name).join(' & ') || page.mapTitle }} phone={phone} />
        <Fees page={page} phone={phone} />
      </View>
      {live?.error ? <ErrorText message={live.error} /> : null}
      <View style={[s.actions, phone && s.actionsPhone]}>
        <Button label="Continue" icon="arrowRight" size="large" block={phone} busy={live?.busy} busyLabel="Saving…" disabled={!page.placesOpen && page.editable} onPress={() => live?.onContinue?.(sittingId)} />
      </View>
      <Sheet visible={choosing} title="Exam sitting centre" onClose={() => setChoosing(false)}>
        {page.venues.map((v) => (
          <Tap
            key={v.id}
            role="radio"
            checked={v.id === sittingId}
            label={v.label}
            style={[s.option, v.id === sittingId && s.optionOn]}
            hoverStyle={s.hover}
            onPress={() => {
              setSitting(v.id);
              setChoosing(false);
            }}>
            <View style={s.flex}>
              <Text style={s.boardName}>{v.label}</Text>
              <Text style={s.small}>{[v.card.hall, v.card.address].filter(Boolean).join(', ')}</Text>
            </View>
            {v.id === sittingId ? <Icon name="check" size={18} color={Maple.blue} /> : null}
          </Tap>
        ))}
      </Sheet>
    </View>
  );
}

export function CentreStepDesk({ page, live }: Props) {
  return (
    <ApplyDesk step="centre" reached={live?.reached} onStep={live?.onStep} onExams={live?.onExams}>
      <Body page={page} live={live} />
    </ApplyDesk>
  );
}

export function CentreStepPhone({ page, live }: Props) {
  return (
    <ApplyPhone step="centre" reached={live?.reached} onStep={live?.onStep} onExams={live?.onExams}>
      <Body page={page} live={live} phone />
    </ApplyPhone>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  full: { width: '100%', flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  column: { flexDirection: 'column', alignItems: 'stretch' },
  hover: { backgroundColor: Maple.blueSoft },
  card: { backgroundColor: L.white, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.panel },
  step: { padding: Space.xl, marginBottom: Space.lg },
  stepPhone: { padding: Space.md, marginBottom: 0 },
  stepHead: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  stepTitle: { ...TypeScale.displayCard, color: L.navy },
  stepTitlePhone: { ...TypeScale.pageTitle },
  lead: { ...TypeScale.lead, color: L.body, marginTop: Space.xxs, marginBottom: Space.lg },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xl },
  boardCol: { width: '40%' },
  right: { flex: 1 },
  fieldLabel: { ...TypeScale.label, fontWeight: '600', color: L.navy, marginBottom: Space.xs },
  required: { color: Maple.errorText },
  select: { height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: Maple.borderStrong, borderRadius: Radii.control, paddingHorizontal: Space.md, backgroundColor: L.white },
  selectValue: { flexDirection: 'row', alignItems: 'center', gap: Space.md, flex: 1 },
  selectText: { ...TypeScale.lead, color: L.navy },
  boardList: { marginTop: Space.xxs, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control, padding: Space.xxs, backgroundColor: L.white },
  boardRow: { flexDirection: 'row', alignItems: 'center', gap: Space.md, paddingHorizontal: Space.sm, paddingVertical: Space.sm, borderRadius: Radii.control },
  boardRowOn: { backgroundColor: Maple.blueSoft },
  boardName: { ...TypeScale.body, fontWeight: '600', color: L.navy },
  checkSpace: { width: 20 },
  small: { ...TypeScale.bodySecondary, color: L.body },
  body: { ...TypeScale.body, color: L.body },
  badge: { backgroundColor: Maple.blueSelected, borderRadius: Radii.control, paddingHorizontal: Space.sm, paddingVertical: Space.xxs },
  badgeText: { ...TypeScale.body, color: L.navy },
  selected: { flexDirection: 'row', alignItems: 'center', gap: Space.md, backgroundColor: Maple.successSoft, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.card, padding: Space.md, marginBottom: Space.lg },
  tick: { width: 26, height: 26, borderRadius: Radii.pill, backgroundColor: Maple.successText, alignItems: 'center', justifyContent: 'center' },
  selectedTitle: { ...TypeScale.sectionTitle, color: L.navy },
  greenBadge: { backgroundColor: Maple.white, borderRadius: Radii.control, paddingHorizontal: Space.md, paddingVertical: Space.xs },
  greenBadgeText: { ...TypeScale.body, fontWeight: '600', color: Maple.successText },
  centres: { flexDirection: 'row', gap: Space.lg },
  centre: { flex: 1, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.card, padding: Space.md, gap: Space.sm },
  centreHead: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  centreKind: { ...TypeScale.body, fontWeight: '600', color: L.navy },
  centreName: { ...TypeScale.sectionTitle, fontSize: TypeScale.displayCard.fontSize, lineHeight: TypeScale.displayCard.lineHeight, color: L.navy, marginTop: Space.xxs },
  numberRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.xs, marginTop: Space.xxs },
  numberBadge: { backgroundColor: Maple.blueSelected, borderRadius: Radii.control, paddingHorizontal: Space.sm, paddingVertical: 2 },
  numberText: { ...TypeScale.body, fontWeight: '700', color: L.navy },
  change: { paddingHorizontal: Space.sm, paddingVertical: Space.xxs, borderRadius: Radii.control },
  changeText: { ...TypeScale.label, fontWeight: '600', color: Maple.blueText },
  centreRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  capacity: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Space.xs },
  centreLabel: { ...TypeScale.body, fontWeight: '600', color: L.navy, width: 72 },
  slots: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Maple.successSoft, borderRadius: Radii.control, paddingHorizontal: Space.xs, paddingVertical: 2 },
  slotsFull: { backgroundColor: Maple.errorSoft },
  slotsText: { ...TypeScale.meta, color: Maple.successText },
  slotsTextFull: { color: Maple.errorText },
  bottom: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xl, marginTop: Space.xl },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, marginBottom: Space.md },
  cardTitle: { ...TypeScale.sectionTitle, color: L.navy },
  cardTitleLight: { fontWeight: '400' },
  planCard: { flex: 3, padding: Space.sm, paddingTop: Space.md },
  plan: { height: PLAN_HEIGHT, borderRadius: Radii.control, overflow: 'hidden', backgroundColor: Maple.canvas, borderWidth: 1, borderColor: Maple.border },
  planEmpty: { textAlign: 'center', marginTop: PLAN_HEIGHT / 2 - 10 },
  pin: { position: 'absolute', flexDirection: 'row', alignItems: 'flex-start', gap: Space.xs },
  marker: { width: 24, height: 24, borderRadius: Radii.pill, backgroundColor: L.navy, borderWidth: 3, borderColor: Maple.white, alignItems: 'center', justifyContent: 'center' },
  markerDot: { width: 6, height: 6, borderRadius: Radii.pill, backgroundColor: Maple.white },
  callout: { backgroundColor: L.white, borderWidth: 1, borderColor: Maple.borderStrong, borderRadius: Radii.control, paddingHorizontal: Space.sm, paddingVertical: Space.xxs },
  calloutName: { ...TypeScale.label, fontWeight: '600', color: L.navy },
  north: { ...TypeScale.label, fontWeight: '700', color: L.body, position: 'absolute', top: Space.sm, right: Space.md },
  scale: { position: 'absolute', left: Space.md, bottom: Space.sm, backgroundColor: L.white, borderRadius: Radii.control, paddingHorizontal: Space.sm, paddingVertical: Space.xxs },
  scaleLabels: { flexDirection: 'row', justifyContent: 'space-between' },
  scaleText: { ...TypeScale.meta, color: L.navy },
  scaleBar: { height: 6, borderLeftWidth: 2, borderRightWidth: 2, borderBottomWidth: 2, borderColor: L.navy, alignItems: 'center' },
  scaleTick: { width: 2, height: 4, backgroundColor: L.navy, marginTop: 2 },
  feeCard: { flex: 2, padding: Space.lg },
  feeRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Space.sm, borderBottomWidth: 1, borderBottomColor: Maple.border },
  feeLabel: { ...TypeScale.lead, color: L.navy, flex: 1 },
  feeAmount: { ...TypeScale.lead, color: L.navy },
  totalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: Space.md, borderTopWidth: 1, borderTopColor: Maple.borderStrong, paddingTop: Space.sm },
  totalLabel: { ...TypeScale.sectionTitle, color: L.navy },
  total: { backgroundColor: Maple.successSoft, borderRadius: Radii.control, paddingHorizontal: Space.md, paddingVertical: Space.xs },
  totalText: { ...TypeScale.sectionTitle, color: L.navy },
  actions: { alignItems: 'flex-end', marginTop: Space.xl },
  actionsPhone: { alignItems: 'stretch' },
  option: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: Space.md, paddingHorizontal: Space.md, paddingVertical: Space.sm, borderRadius: Radii.control },
  optionOn: { backgroundColor: Maple.blueSelected },
});
