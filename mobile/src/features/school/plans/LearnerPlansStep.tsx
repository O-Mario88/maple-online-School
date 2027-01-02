/**
 * Step 5 of School Onboarding, Learners' Plans: each learner's own Maple plan, the phone that pays for it, and who
 * has paid. The school ticks the learners whose payment is agreed, and each phone that pays gets its own request.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, ErrorText, Loading, Tap } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { LengthToggle } from '@/features/access/LengthToggle';
import { PickMenu } from '@/features/command/users-growth/PickMenu';
import { Btn, Pill } from '@/features/portal/PortalParts';
import { BLUE, BODY, LINE, NAVY, WHITE } from '@/features/portal/tokens';
import { Cell, type Column, DataTable, MiniBtn } from '@/features/school/kit/AdminKit';
import {
  anyAsked,
  type Asked,
  type Choice,
  choiceName,
  choiceOf,
  firstChoice,
  type LearnerPlan,
  type LearnerPlans,
  lengthsOf,
  localPhone,
  money,
  networks,
  paidLine,
  paymentsCount,
  planPicks,
  type PlansDesk,
  priceOf,
  STATUS_TONE,
  statusWords,
} from '@/lib/school/learner-plans';
import { toast } from '@/lib/toast';

import { AskPaymentBox, ChangePlanBox, NumberBox, SureBox } from './PlanBoxes';

/** A long roster opens this many learners at a time. */
const SHOWN = 20;

type Box = { kind: 'sure' } | { kind: 'phone' | 'plan' | 'again'; learner: LearnerPlan };

/** The step's choices: the plan for everyone, the ones changed for a learner, and who is ticked. */
function useStep(desk: PlansDesk) {
  const [picked, setPicked] = useState<Choice | null>(null);
  const [own, setOwn] = useState<Readonly<Record<number, Choice>>>({});
  const [off, setOff] = useState<ReadonlySet<number>>(new Set());
  const [box, setBox] = useState<Box | null>(null);
  const page = desk.page;
  const everyone = picked ?? (page ? firstChoice(page) : { plan: '', billing: 'Termly' as const });
  const choice = (l: LearnerPlan) => choiceOf(l, own[l.id] ?? everyone);
  // Those never asked, with a number: one who was asked has their own "Ask again".
  const ready = (l: LearnerPlan) => l.status === 'not_asked' && l.can_ask;
  const ticked = (page?.learners ?? []).filter((l) => ready(l) && !off.has(l.id));
  const toggle = (l: LearnerPlan) => {
    if (!ready(l)) return toast(l.status === 'no_phone' ? 'Add the number that pays first.' : `${l.name}: ${statusWords(l).toLowerCase()}.`);
    setOff((was) => new Set(was.has(l.id) ? [...was].filter((x) => x !== l.id) : [...was, l.id]));
  };
  return {
    everyone,
    setEveryone: (c: Choice) => {
      setPicked(c);
      setOwn({});
    },
    setOwn: (id: number, c: Choice) => setOwn((was) => ({ ...was, [id]: c })),
    choice,
    ready,
    ticked,
    toggle,
    asked: ticked.map((l): Asked => ({ learner_id: l.id, ...choice(l) })),
    /** Whether anyone is left to ask for the first time. */
    asking: !anyAsked(page) || (page?.learners.some(ready) ?? false),
    box,
    setBox,
  };
}
type Step = ReturnType<typeof useStep>;

function PickField({ label, picks, chosen, onPick }: { label: string; picks: readonly { key: string; label: string }[]; chosen: string; onPick: (key: string) => void }) {
  const shown = picks.find((p) => p.key === chosen)?.label ?? 'Choose';
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <PickMenu label={`${label}: ${shown}`} picks={picks} chosen={chosen} onPick={onPick}>
        <View style={s.pick}>
          <Text style={s.pickText} numberOfLines={1}>
            {shown}
          </Text>
          <Icon name="chevronDown" size={16} color={NAVY} />
        </View>
      </PickMenu>
    </View>
  );
}

function PlanPicks({ page, step, phone = false }: { page: LearnerPlans; step: Step; phone?: boolean }) {
  const c = step.everyone;
  return (
    <>
      <View style={phone ? undefined : s.pickBox}>
        <PickField label="Plan" picks={planPicks(page, c.billing)} chosen={c.plan} onPick={(plan) => step.setEveryone({ ...c, plan })} />
      </View>
      <View style={phone ? undefined : s.lengths}>
        <LengthToggle compact={phone} lengths={lengthsOf(page, c.plan)} value={c.billing} onChange={(billing) => step.setEveryone({ ...c, billing })} />
      </View>
    </>
  );
}

const PhoneCell = ({ l, step }: { l: LearnerPlan; step: Step }) =>
  l.phone ? (
    <Tap label={`Change the number that pays for ${l.name}`} onPress={() => step.setBox({ kind: 'phone', learner: l })}>
      <Text style={s.cell}>
        {localPhone(l.phone)} <Text style={s.meta}>{l.network}</Text>
      </Text>
    </Tap>
  ) : (
    <MiniBtn label="Add number" onPress={() => step.setBox({ kind: 'phone', learner: l })} style={s.start} />
  );

function PaymentCell({ l, step }: { l: LearnerPlan; step: Step }) {
  const again = l.can_ask && (l.status === 'not_paid' || l.status === 'paid');
  return (
    <View style={s.payment}>
      <View style={s.standing}>
        <Pill label={statusWords(l)} tone={STATUS_TONE[l.status]} size={12.5} />
        {l.reason ? <Text style={s.meta}>{l.reason}</Text> : null}
      </View>
      {again ? <MiniBtn label={l.status === 'paid' ? 'Ask for more' : 'Ask again'} onPress={() => step.setBox({ kind: 'again', learner: l })} /> : null}
    </View>
  );
}

const amountOf = (page: LearnerPlans, l: LearnerPlan, step: Step) =>
  l.amount !== null && (l.status === 'waiting' || l.status === 'not_paid') ? l.amount : priceOf(page, step.choice(l));

const columnsFor = (page: LearnerPlans, step: Step): readonly Column<LearnerPlan>[] => [
  { label: 'Learner', flex: 1.4, minWidth: 140, render: (l) => <Cell strong>{l.name}</Cell> },
  { label: 'Class', flex: 0.8, minWidth: 80, render: (l) => <Cell>{l.class || '-'}</Cell> },
  { label: 'Phone that pays', flex: 1.6, minWidth: 180, render: (l) => <PhoneCell l={l} step={step} /> },
  {
    label: 'Plan',
    flex: 1.3,
    minWidth: 130,
    render: (l) =>
      l.status === 'not_asked' || l.status === 'no_phone' ? (
        <Tap label={`Change ${l.name}’s plan`} onPress={() => step.setBox({ kind: 'plan', learner: l })}>
          <Text style={s.cell}>{choiceName(page, step.choice(l))}</Text>
        </Tap>
      ) : (
        <Cell>{choiceName(page, step.choice(l))}</Cell>
      ),
  },
  { label: 'To pay', flex: 1, minWidth: 110, render: (l) => <Cell>{l.status === 'paid' ? '-' : money(page.currency, amountOf(page, l, step))}</Cell> },
  { label: 'Payment', flex: 1.7, minWidth: 200, render: (l) => <PaymentCell l={l} step={step} /> },
];

function PhoneRow({ page, l, step, last }: { page: LearnerPlans; l: LearnerPlan; step: Step; last: boolean }) {
  const on = step.ticked.some((x) => x.id === l.id);
  const first = l.status === 'not_asked' || l.status === 'no_phone';
  return (
    <View style={[s.row, !last && s.rowLine]}>
      {first ? (
        <Tap role="checkbox" checked={on} label={`Ask for ${l.name}’s payment`} onPress={() => step.toggle(l)} style={s.checkTap}>
          <View style={[s.check, on && s.checkOn]}>{on ? <Icon name="check" size={14} color={WHITE} /> : null}</View>
        </Tap>
      ) : null}
      <View style={s.grow}>
        <Text style={s.name}>
          {l.name} <Text style={s.meta}>{l.class}</Text>
        </Text>
        {l.phone ? <PhoneCell l={l} step={step} /> : <Text style={s.meta}>Phone number missing</Text>}
        {first ? null : <PaymentCell l={l} step={step} />}
      </View>
      {l.phone ? (
        l.status === 'paid' ? null : (
          <Text style={s.amount}>{money(page.currency, amountOf(page, l, step))}</Text>
        )
      ) : (
        <MiniBtn label="Add number" onPress={() => step.setBox({ kind: 'phone', learner: l })} />
      )}
    </View>
  );
}

function Boxes({ page, desk, step }: { page: LearnerPlans; desk: PlansDesk; step: Step }) {
  const { box } = step;
  const close = () => step.setBox(null);
  if (!box) return null;
  if (box.kind === 'sure') return <SureBox page={page} asked={step.asked} calls={desk} onClose={close} />;
  if (box.kind === 'phone') return <NumberBox page={page} calls={desk} learner={box.learner} onClose={close} />;
  if (box.kind === 'again') return <AskPaymentBox calls={desk} learner={box.learner} onClose={close} />;
  return <ChangePlanBox page={page} learner={box.learner} choice={step.choice(box.learner)} onSave={(c) => step.setOwn(box.learner.id, c)} onClose={close} />;
}

/** The body of the step, under its heading: on a desk a table, on a phone a list with its button at the bottom. */
export function LearnerPlansStep({ desk, phone = false, onFinish }: { desk: PlansDesk; phone?: boolean; onFinish?: () => void }) {
  const step = useStep(desk);
  const [shown, setShown] = useState(SHOWN);
  const page = desk.page;
  const finish = phone && onFinish ? <Btn label="Finish" onPress={onFinish} height={56} textStyle={s.big} /> : null;
  if (!page) {
    if (!desk.failed) return <Loading label="Loading the learners’ plans" />;
    return (
      <View style={s.failed}>
        <ErrorText message="Could not load the learners’ plans." />
        <Button label="Try again" icon="sync" variant="secondary" onPress={desk.retry} />
      </View>
    );
  }
  if (page.learners.length === 0) {
    return (
      <>
        <Text style={s.meta}>Import your learners in step 3 first. They are listed here once they are in your school.</Text>
        {finish}
      </>
    );
  }
  const asking = step.asking && page.closed === '';
  const rows = page.learners.slice(0, shown);
  const n = step.ticked.length;
  const askLabel = n === 0 ? 'Ask for payment' : `Ask for ${paymentsCount(n)}`;
  const ask = () => (n === 0 ? toast('Tick at least one learner whose payment is agreed.') : step.setBox({ kind: 'sure' }));
  return (
    <>
      {page.closed ? <Text style={s.banner}>{page.closed}</Text> : null}
      {anyAsked(page) ? <Text style={s.banner}>{paidLine(page)}</Text> : null}
      {asking && phone ? <PlanPicks page={page} step={step} phone /> : null}
      {asking && !phone ? (
        <View style={s.controls}>
          <PlanPicks page={page} step={step} />
          <View style={s.grow} />
          <Btn label={askLabel} onPress={ask} height={44} />
        </View>
      ) : null}
      {phone ? (
        <View>
          {rows.map((l, i) => (
            <PhoneRow key={l.id} page={page} l={l} step={step} last={i === rows.length - 1} />
          ))}
        </View>
      ) : (
        <DataTable
          columns={columnsFor(page, step)}
          rows={rows}
          rowKey={(l) => String(l.id)}
          check={asking}
          selected={new Set(asking ? step.ticked.map((l) => String(l.id)) : [])}
          onToggle={(key) => {
            const l = rows.find((x) => String(x.id) === key);
            if (l) step.toggle(l);
          }}
        />
      )}
      {shown < page.learners.length ? (
        <View style={s.more}>
          <Text style={s.meta}>{`Showing ${rows.length} of ${page.learners.length}`}</Text>
          <MiniBtn label="Show more" onPress={() => setShown((v) => v + SHOWN)} />
        </View>
      ) : null}
      {asking && !phone ? <Text style={s.meta}>{`Any ${networks(page)} number can pay. Press a number to change it. Tick only the learners whose payment is agreed. You can change the plan for one learner from their row.`}</Text> : null}
      {phone ? asking ? <Btn label={askLabel} onPress={ask} height={56} textStyle={s.big} /> : finish : null}
      <Boxes page={page} desk={desk} step={step} />
    </>
  );
}

const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  start: { alignSelf: 'flex-start', marginVertical: Space.xs },
  controls: { flexDirection: 'row', alignItems: 'flex-end', flexWrap: 'wrap', gap: 14 },
  pickBox: { width: 330 },
  lengths: { minHeight: 44, justifyContent: 'center' },
  field: { gap: 6 },
  label: { fontSize: 13.5, fontWeight: '600', color: NAVY },
  pick: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, height: 44, paddingHorizontal: 14, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  pickText: { flex: 1, fontSize: 14, color: NAVY },
  cell: { fontSize: 14, lineHeight: 20, color: NAVY },
  meta: { fontSize: 13.5, lineHeight: 19, color: BODY },
  banner: { padding: 14, borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSoft, fontSize: 14.5, lineHeight: 20, color: NAVY, overflow: 'hidden' },
  payment: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: Space.sm, rowGap: Space.xs, paddingVertical: Space.xs },
  standing: { gap: Space.xxs, alignItems: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm, paddingVertical: 14 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: Maple.border },
  name: { fontSize: 15, lineHeight: 21, fontWeight: '600', color: NAVY },
  amount: { fontSize: 14.5, lineHeight: 21, fontWeight: '600', color: NAVY },
  checkTap: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  check: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 5, borderWidth: 1.5, borderColor: Maple.borderStrong, backgroundColor: WHITE },
  checkOn: { borderColor: BLUE, backgroundColor: BLUE },
  more: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.sm },
  failed: { alignItems: 'flex-start', gap: Space.sm },
  big: { fontSize: 18 },
});
