/** The small boxes of learners' plans: add a parent's number, change one learner's plan, be sure, and ask one parent. */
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
  parentsCount,
  planPicks,
  type PlansCalls,
  priceOf,
  statusWords,
} from '@/lib/school/learner-plans';
import { toast } from '@/lib/toast';

const NOT_BEFORE = 'Nothing is taken until the parent enters their own PIN. Never ask a parent for their PIN.';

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

export function NumberBox({ calls, learner, onClose }: { calls: PlansCalls; learner: LearnerPlan; onClose: () => void }) {
  const [phone, setPhone] = useState(localPhone(learner.phone));
  const [problem, setProblem] = useState<string | null>(null);
  const save = async () => {
    if (!phone.trim()) return setProblem('Type the parent’s phone number.');
    const refused = await calls.setPhone(learner.id, phone.trim());
    if (refused) return setProblem(refused);
    toast(`Number saved for ${learner.name}’s parent.`);
    onClose();
  };
  return (
    <Drawer visible title={`${learner.name}’s parent`} onClose={onClose}>
      <TextBox label="Parent’s phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="off" />
      <Text style={s.text}>The request to pay goes to this number, so it must be the one the parent pays from.</Text>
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
      <Text style={s.text}>{`Their parent will be asked for ${money(page.currency, priceOf(page, next))}.`}</Text>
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

/** Before many parents are asked at once: how much, that nothing is taken without a PIN, and that they agreed. */
export function SureBox({ page, asked, calls, onClose }: { page: LearnerPlans; asked: readonly Asked[]; calls: PlansCalls; onClose: () => void }) {
  const [agreed, setAgreed] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const amounts = asked.map((a) => priceOf(page, a));
  const same = amounts.every((x) => x === amounts[0]);
  const total = amounts.reduce((sum, x) => sum + x, 0);
  const one = asked.length === 1;
  const send = async () => {
    if (!agreed) return setProblem('Tick the box once these parents have agreed.');
    const refused = await calls.ask(asked);
    if (refused) return setProblem(refused);
    toast(`${parentsCount(asked.length)} asked. Each one enters their own PIN.`);
    onClose();
  };
  return (
    <Drawer visible title={`Ask ${parentsCount(asked.length)} to pay?`} onClose={onClose}>
      <Text style={s.text}>
        {`${one ? 'The' : 'Each'} parent gets a request ${same ? 'for ' : ''}`}
        {same ? <Text style={s.strong}>{money(page.currency, amounts[0])}</Text> : null}
        {`${same ? ' ' : ''}on their phone now${same ? '' : `, ${money(page.currency, total)} in all`}. The request comes from their network, ${networks(page)}.`}
      </Text>
      <Note>{NOT_BEFORE}</Note>
      <CheckLine label="These parents have agreed" checked={agreed} onPress={() => setAgreed((v) => !v)}>
        These parents have agreed, have their phone with them and have enough money on it.
      </CheckLine>
      <Problem says={problem} />
      <PageButton label={one ? 'Send the request' : 'Send the requests'} block onPress={send} />
      <PageButton label="Cancel" look="quiet" block onPress={onClose} />
    </Drawer>
  );
}

/** Asks one learner's parent, from Rosters or again after a request that wasn't paid. */
export function AskParentBox({ calls, learner, onClose }: { calls: PlansCalls; learner: { id: number; name: string }; onClose: () => void }) {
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
  const title = `Ask ${learner.name}’s parent to pay`;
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
  if (l.status === 'waiting') return 'Waiting for the PIN. The parent has a few minutes to answer.';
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
    if (!phone.trim()) return setProblem('Type the parent’s phone number.');
    const refused = (phone.trim() === stored ? null : await calls.setPhone(learner.id, phone.trim())) ?? (await calls.ask([{ learner_id: learner.id, ...choice }]));
    if (refused) return setProblem(refused);
    toast(`${learner.name}’s parent has been asked. They enter their own PIN.`);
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
          <TextBox label="Parent’s phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="off" />
          <ChoiceFields page={page} choice={choice} onChange={setChoice} />
          <Note>{`The parent gets a request for ${money(page.currency, priceOf(page, choice))} and enters their own PIN. Nothing is taken before that.`}</Note>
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
  name: { ...TypeScale.body, fontWeight: '600', color: Maple.navy },
  note: { padding: Space.sm, borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSoft },
});
