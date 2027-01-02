/** The small boxes of learners' plans: the number that pays, one learner's plan, be sure, and ask for one payment.
 * Any number can pay, a parent's, a relative's or a sponsor's (Edwin, 2 Jan 2027), so the words never say whose it is. */
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Loading } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { LengthToggle } from '@/features/access/LengthToggle';
import { PageButton, TextBox } from '@/features/learner/activity/parts';
import { CheckLine } from '@/features/public/for-teachers/apply/FormParts';
import { Drawer, Problem, SelectBox } from '@/features/teacher/marking/marking-parts';
import {
  type Asked,
  type Choice,
  choiceOf,
  firstChoice,
  type LearnerPlan,
  type LearnerPlans,
  lengthsOf,
  localPhone,
  money,
  networks,
  paymentsCount,
  planPicks,
  type PlansCalls,
  priceOf,
  statusWords,
} from '@/lib/school/learner-plans';
import { toast } from '@/lib/toast';

const NOT_BEFORE = 'Nothing is taken until the person paying enters their own PIN. Never ask anyone for their PIN.';

/** The plan and how long it is for, one under the other. */
function ChoiceFields({ page, choice, onChange }: { page: LearnerPlans; choice: Choice; onChange: (c: Choice) => void }) {
  return (
    <>
      <SelectBox label="Plan" showLabel value={choice.plan} options={planPicks(page, choice.billing)} onChange={(plan) => onChange({ ...choice, plan })} />
      <LengthToggle compact lengths={lengthsOf(page, choice.plan)} value={choice.billing} onChange={(billing) => onChange({ ...choice, billing })} />
    </>
  );
}

const Note = ({ children }: { children: string }) => (
  <View style={s.note}>
    <Text style={s.text}>{children}</Text>
  </View>
);

/** The one box for the number, and who it may belong to. */
function PayingPhone({ page, value, onChange }: { page: LearnerPlans; value: string; onChange: (phone: string) => void }) {
  return (
    <View style={s.phone}>
      <TextBox label="Phone that pays" value={value} onChangeText={onChange} keyboardType="phone-pad" autoComplete="off" />
      <Text style={s.text}>{`Any ${networks(page)} number can pay: a parent’s, a relative’s or a sponsor’s.`}</Text>
    </View>
  );
}

export function NumberBox({ page, calls, learner, onClose }: { page: LearnerPlans; calls: PlansCalls; learner: LearnerPlan; onClose: () => void }) {
  const [phone, setPhone] = useState(localPhone(learner.phone));
  const [problem, setProblem] = useState<string | null>(null);
  const save = async () => {
    if (!phone.trim()) return setProblem('Type the phone number that pays.');
    const refused = await calls.setPhone(learner.id, phone.trim());
    if (refused) return setProblem(refused);
    toast(`Number saved for ${learner.name}.`);
    onClose();
  };
  return (
    <Drawer visible title={`Who pays for ${learner.name}`} onClose={onClose}>
      <PayingPhone page={page} value={phone} onChange={setPhone} />
      <Problem says={problem} />
      <PageButton label="Save the number" block onPress={save} />
    </Drawer>
  );
}

export function ChangePlanBox({ page, learner, choice, onSave, onClose }: { page: LearnerPlans; learner: LearnerPlan; choice: Choice; onSave: (c: Choice) => void; onClose: () => void }) {
  const [next, setNext] = useState(choice);
  return (
    <Drawer visible title={`${learner.name}’s plan`} onClose={onClose}>
      <ChoiceFields page={page} choice={next} onChange={setNext} />
      <Text style={s.text}>{`The request will be for ${money(page.currency, priceOf(page, next))}.`}</Text>
      <PageButton
        label="Use this plan"
        block
        onPress={() => {
          onSave(next);
          onClose();
        }}
      />
    </Drawer>
  );
}

/** Before many requests are sent at once: how much, that nothing is taken without a PIN, and that they agreed. */
export function SureBox({ page, asked, calls, onClose }: { page: LearnerPlans; asked: readonly Asked[]; calls: PlansCalls; onClose: () => void }) {
  const [agreed, setAgreed] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const amounts = asked.map((a) => priceOf(page, a));
  const same = amounts.every((x) => x === amounts[0]);
  const total = amounts.reduce((sum, x) => sum + x, 0);
  const one = asked.length === 1;
  const send = async () => {
    if (!agreed) return setProblem('Tick the box once the people paying have agreed.');
    const refused = await calls.ask(asked);
    if (refused) return setProblem(refused);
    toast(`${one ? 'Request' : 'Requests'} sent. Whoever pays enters their own PIN.`);
    onClose();
  };
  return (
    <Drawer visible title={`Ask for ${paymentsCount(asked.length)}?`} onClose={onClose}>
      <Text style={s.text}>
        {`${one ? 'The phone that pays' : 'Each phone that pays'} gets a request ${same ? 'for ' : ''}`}
        {same ? <Text style={s.strong}>{money(page.currency, amounts[0])}</Text> : null}
        {`${same ? ' ' : ''}now${same ? '' : `, ${money(page.currency, total)} in all`}. The request comes from its network, ${networks(page)}.`}
      </Text>
      <Note>{NOT_BEFORE}</Note>
      <CheckLine label="The people paying have agreed" checked={agreed} onPress={() => setAgreed((v) => !v)}>
        The people paying have agreed, have the phone with them and have enough money on it.
      </CheckLine>
      <Problem says={problem} />
      <PageButton label={one ? 'Send the request' : 'Send the requests'} block onPress={send} />
      <PageButton label="Cancel" look="quiet" block onPress={onClose} />
    </Drawer>
  );
}

/** Asks for one learner's payment, from Rosters or again after a request that wasn't paid. */
export function AskPaymentBox({ calls, learner, onClose }: { calls: PlansCalls; learner: { id: number; name: string }; onClose: () => void }) {
  const [got, setGot] = useState<LearnerPlans | string | null>(null);
  const { load } = calls;
  const id = learner.id;
  useEffect(() => {
    let here = true;
    void load(id).then((page) => {
      if (here) setGot((was) => was ?? page);
    });
    return () => {
      here = false;
    };
  }, [load, id]);
  const title = `Ask for ${learner.name}’s payment`;
  const theirs = got && typeof got !== 'string' ? got.learners[0] : undefined;
  if (got && typeof got !== 'string' && theirs) return <AskForm title={title} page={got} learner={theirs} calls={calls} onClose={onClose} />;
  return (
    <Drawer visible title={title} onClose={onClose}>
      {got === null ? <Loading label="Loading the plan" /> : <Problem says={typeof got === 'string' ? got : 'This learner is no longer at the school.'} />}
    </Drawer>
  );
}

/** How the learner stands, under their name. */
function standing(l: LearnerPlan): string {
  if (l.status === 'paid') return statusWords(l);
  if (l.status === 'waiting') return 'Waiting for the PIN. The person paying has a few minutes to answer.';
  return l.reason ? `On the Free plan. Last request: ${l.reason}` : 'On the Free plan';
}

function AskForm({ title, page, learner, calls, onClose }: { title: string; page: LearnerPlans; learner: LearnerPlan; calls: PlansCalls; onClose: () => void }) {
  const stored = localPhone(learner.phone);
  const [phone, setPhone] = useState(stored);
  const [choice, setChoice] = useState(() => {
    const before = choiceOf(learner, firstChoice(page));
    return page.plans.some((p) => p.id === before.plan) ? before : firstChoice(page);
  });
  const [problem, setProblem] = useState<string | null>(null);
  const closed = page.closed || (learner.phone && !learner.can_ask ? 'There is nothing to ask for now.' : '');
  const send = async () => {
    if (!phone.trim()) return setProblem('Type the phone number that pays.');
    const refused = (phone.trim() === stored ? null : await calls.setPhone(learner.id, phone.trim())) ?? (await calls.ask([{ learner_id: learner.id, ...choice }]));
    if (refused) return setProblem(refused);
    toast('Request sent. Whoever pays enters their own PIN.');
    onClose();
  };
  return (
    <Drawer visible title={title} onClose={onClose}>
      <View>
        <Text style={s.name}>{learner.name}</Text>
        <Text style={s.text}>{standing(learner)}</Text>
      </View>
      {closed ? (
        <Note>{closed}</Note>
      ) : (
        <>
          <PayingPhone page={page} value={phone} onChange={setPhone} />
          <ChoiceFields page={page} choice={choice} onChange={setChoice} />
          <Note>{`This phone gets a request for ${money(page.currency, priceOf(page, choice))}. Nothing is taken until the person paying enters their own PIN.`}</Note>
          <Problem says={problem} />
          <PageButton label="Send the request" block onPress={send} />
        </>
      )}
      <PageButton label={closed ? 'Close' : 'Cancel'} look="quiet" block onPress={onClose} />
    </Drawer>
  );
}

const s = StyleSheet.create({
  text: { ...TypeScale.body, color: Maple.secondary },
  strong: { fontWeight: '700', color: Maple.navy },
  phone: { gap: Space.xs },
  name: { ...TypeScale.body, fontWeight: '600', color: Maple.navy },
  note: { padding: Space.sm, borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSoft },
});
