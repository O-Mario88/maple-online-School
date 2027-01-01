import { useState } from 'react';

import { type Cycle, CYCLES, planPrice } from '@/lib/billing';
import { formatMoney } from '@/lib/finance/fees';
import type { Picture } from '@/components/picture';
import { toastMs } from '@/lib/toast';

/** A study pass as the page shows it. */
export interface Plan {
  id: string;
  name: string;
  title: string;
  monthly: number;
  blurb: string;
  long: string;
  popular: boolean;
  icon: Picture;
  features: readonly { label: string; on: boolean }[];
}

/** A saved way to pay. */
export interface Method {
  id: string;
  kind: 'card' | 'mtn' | 'airtel';
  label: string;
  sub: string;
  logo: Picture;
  primary: boolean;
}

/** One line of Recent Purchases. */
export interface PurchaseRow {
  id: string;
  title: string;
  amount: number;
  /** The money it was paid in, where that isn't Uganda shillings. */
  currency?: string;
  date: string;
  method: string;
  icon: Picture;
}

export type Standing = 'paid' | 'trial' | 'ended';

/** Everything the page draws: the design's sample (mock/billing-hub.ts) or the API's (billing-from-api.ts). */
export interface Hub {
  learner: string;
  today: string;
  /**
   * The pass they hold, or '' where they have never paid for one. standing says whether its days are paid for, whether
   * they are in their free month, or whether either has ended; renews is that day. next is a cheaper pass waiting for it.
   */
  current: { plan: string; standing: Standing; cycle: Cycle; renews: string; autoRenew: boolean; next?: { plan: Plan['id']; cycle: Cycle } | null };
  plans: readonly Plan[];
  included: readonly string[];
  credits: { balance: number; cap: number; packs: readonly { amount: number }[] };
  methods: readonly Method[];
  purchases: readonly PurchaseRow[];
  referral: { reward: number; code: string };
  icons: { trophy: Picture; wallet: Picture; bolt: Picture; gift: Picture; credits: Picture; pass: Picture };
  /** Each kind of method's logo, for adding one. */
  logos: Readonly<Record<Method['kind'], Picture>>;
}

/**
 * What the page's buttons do on the API. Without them (the design build) payments are simulated. Each answers
 * with the message to show; the live page refetches its records afterwards, so the hub always shows them.
 */
export interface BillingOps {
  topUp: (amount: number, method: Method | undefined) => Promise<string>;
  addMethod: (kind: 'mtn' | 'airtel', phone: string) => Promise<string>;
  makePrimary: (id: string) => Promise<string>;
  removeMethod: (id: string) => Promise<string>;
  /** Buying or switching a pass (a cheaper one waits for the renewal date) and turning auto-renew off or on. */
  payPlan: (plan: Plan['id'], cycle: Cycle, method: Method | undefined) => Promise<string>;
  setAutoRenew: (on: boolean) => Promise<string>;
}
export type PhoneTab = 'overview' | 'wallet' | 'history';

/** What is being paid for in the payment dialog. */
export type PayFor = { type: 'credits'; pack: number } | { type: 'plan'; plan: Plan['id']; cycle: Cycle };
export type Dialog = { kind: 'pay'; what: PayFor } | { kind: 'switch'; plan: Plan['id']; cycle: Cycle } | { kind: 'manage' } | { kind: 'compare' } | { kind: 'method' } | { kind: 'receipt'; id: string } | null;

const ADD_A_NUMBER = 'Add a mobile money number to pay with first.';

/** A pass's place in the list: the passes come cheapest first, so a lower place is a downgrade. */
const rankOf = (hub: Hub, id: Plan['id']) => hub.plans.findIndex((p) => p.id === id);
/** Whether this is the pass they are paying for now. One that has ended can be bought again. */
const isHeld = (current: Hub['current'], id: Plan['id'], cycle: Cycle) => current.standing === 'paid' && current.plan === id && current.cycle === cycle;

/** What choosing a pass opens: a downgrade waits for the renewal date while days are paid for; anything else is paid now. */
export function choiceDialog(hub: Hub, current: Hub['current'], id: Plan['id'], cycle: Cycle): Dialog {
  if (rankOf(hub, id) < 0 || isHeld(current, id, cycle)) return null;
  if (current.standing === 'paid' && rankOf(hub, id) < rankOf(hub, current.plan)) return { kind: 'switch', plan: id, cycle };
  return { kind: 'pay', what: { type: 'plan', plan: id, cycle } };
}

/** The current plan in words: what it is, what it costs, and what its date means. */
export function currentWords(hub: Hub, current: Hub['current']) {
  const held = hub.plans.find((p) => p.id === current.plan);
  const ended = current.standing === 'ended';
  const month = CYCLES.monthly.unit;
  const plan =
    held && current.standing !== 'trial'
      ? { title: held.title, about: held.long, price: planPrice(held.monthly, current.cycle).total, unit: CYCLES[current.cycle].unit }
      : { title: 'Your free month', about: ended ? 'Your first month with everything on Maple open.' : 'Everything on Maple is open until your free month ends.', price: 0, unit: month };
  if (ended) return { ...plan, chip: 'Ended', on: false, when: `Ended on ${current.renews}` };
  if (current.standing === 'trial') return { ...plan, chip: 'Free month', on: true, when: `Free until ${current.renews}` };
  return current.autoRenew
    ? { ...plan, chip: 'Active', on: true, when: `Next renewal: ${current.renews}` }
    : { ...plan, chip: `Ends ${current.renews}`, on: false, when: `Active until ${current.renews}` };
}

/** A short pause so the payment feels like it is being confirmed with the provider. */
const PAY_MS = 1200;

/**
 * The Billing & Subscriptions page state. wanted is a pass chosen on the Plans page, and wantedCycle its length, whose payment opens first. With ops (the live page) every button calls the API and the records
 * shown are the hub's; without (the design build on sample data) payments are simulated.
 */
export function useBilling(hub: Hub, ops?: BillingOps, wanted?: string, wantedCycle: Cycle = 'monthly') {
  const asked = wanted ? choiceDialog(hub, hub.current, wanted, wantedCycle) : null;
  const needsMethod = asked?.kind === 'pay' && hub.methods.length === 0;
  const [cycleTab, setCycleTab] = useState<Cycle>(wanted ? wantedCycle : 'monthly');
  const [samplePending, setPending] = useState<{ plan: Plan['id']; cycle: Cycle } | null>(null);
  const [sampleBalance, setBalance] = useState(hub.credits.balance);
  const [pack, setPack] = useState(1);
  const [sampleMethods, setMethods] = useState<readonly Method[]>(hub.methods);
  const [samplePurchases, setPurchases] = useState<readonly PurchaseRow[]>(hub.purchases);
  const [sampleCurrent, setCurrent] = useState(hub.current);
  const balance = ops ? hub.credits.balance : sampleBalance;
  const methods = ops ? hub.methods : sampleMethods;
  const purchases = ops ? hub.purchases : samplePurchases;
  const current = ops ? hub.current : sampleCurrent;
  const pending = ops ? (hub.current.next ?? null) : samplePending;
  const [dialog, setDialog] = useState<Dialog>(needsMethod ? { kind: 'method' } : asked);
  /** The payment a missing method held up: it opens once a number is saved. */
  const [held, setHeld] = useState<Dialog>(needsMethod ? asked : null);
  const [chosen, setPayWith] = useState<string | null>(null);
  const payWith = chosen && methods.some((m) => m.id === chosen) ? chosen : (methods.find((m) => m.primary)?.id ?? methods[0]?.id ?? '');
  const [paying, setPaying] = useState(false);
  const [phoneTab, setPhoneTab] = useState<PhoneTab>('overview');
  const [allPurchases, setAllPurchases] = useState(false);
  const [toastText, setToastText] = useState<string | null>(needsMethod ? ADD_A_NUMBER : null);
  const toast = (m: string) => {
    setToastText(m);
    setTimeout(() => setToastText((t) => (t === m ? null : t)), toastMs(m));
  };
  const plan = (id: Plan['id']) => hub.plans.find((p) => p.id === id) ?? hub.plans[1];
  const method = (id: string): Method | undefined => methods.find((m) => m.id === id) ?? methods[0];
  /** Runs one API call, showing its answer or what went wrong. */
  const call = async (run: () => Promise<string>) => {
    try {
      toast(await run());
      return true;
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
      return false;
    }
  };
  const priceOf = (what: PayFor) => {
    if (what.type === 'credits') {
      const amount = hub.credits.packs[what.pack].amount;
      return { title: `Study Credits (${formatMoney(amount, 'UGX')})`, amount, icon: hub.icons.credits };
    }
    const p = plan(what.plan);
    return { title: `${p.name} (${CYCLES[what.cycle].label})`, amount: planPrice(p.monthly, what.cycle).total, icon: hub.icons.pass };
  };
  /** Paying needs a saved method: without one, adding a number comes first and the payment opens after it. */
  const show = (d: Dialog) => {
    const waits = d?.kind === 'pay' && methods.length === 0;
    setHeld(waits ? d : null);
    setDialog(waits ? { kind: 'method' } : d);
    if (waits) toast(ADD_A_NUMBER);
  };
  const record = (title: string, amount: number, icon: Picture) =>
    setPurchases((list) => [{ id: `r-${1043 + list.length - hub.purchases.length}`, title, amount, date: hub.today, method: method(payWith)?.label ?? '', icon }, ...list]);

  return {
    hub,
    cycleTab,
    setCycleTab,
    current,
    words: currentWords(hub, current),
    isCurrent: (id: Plan['id'], cycle: Cycle) => isHeld(current, id, cycle),
    /** The design build pays nothing; the live page never says so. */
    preview: !ops,
    currentPlan: plan(current.plan),
    pending,
    plan,
    balance,
    pack,
    setPack,
    methods,
    method,
    purchases: allPurchases ? purchases : purchases.slice(0, 5),
    allPurchases,
    toggleAllPurchases: () => setAllPurchases(!allPurchases),
    purchase: (id: string) => purchases.find((p) => p.id === id),
    dialog,
    close: () => {
      if (!paying) show(null);
    },
    open: show,
    choose: (id: Plan['id'], cycle: Cycle) => {
      if (!isHeld(current, id, cycle)) show(choiceDialog(hub, current, id, cycle));
    },
    confirmSwitch: (id: Plan['id'], cycle: Cycle) => {
      if (ops) {
        setDialog(null);
        void call(() => ops.payPlan(id, cycle, method(payWith)));
        return;
      }
      setPending({ plan: id, cycle });
      setDialog(null);
      toast(`${plan(id).name} starts on ${current.renews}. No charge today.`);
    },
    priceOf,
    payWith,
    setPayWith,
    paying,
    pay: (what: PayFor) => {
      if (ops) {
        setPaying(true);
        const run = what.type === 'credits'
          ? () => ops.topUp(hub.credits.packs[what.pack].amount, method(payWith))
          : () => ops.payPlan(what.plan, what.cycle, method(payWith));
        void call(run).then((ok) => {
          setPaying(false);
          if (ok) setDialog(null);
        });
        return;
      }
      setPaying(true);
      setTimeout(() => {
        const p = priceOf(what);
        record(p.title, p.amount, p.icon);
        if (what.type === 'credits') setBalance((b) => b + hub.credits.packs[what.pack].amount);
        else {
          setCurrent((c) => ({ ...c, plan: what.plan, standing: 'paid', cycle: what.cycle, autoRenew: true }));
          setPending(null);
        }
        setPaying(false);
        setDialog(null);
        toast(`Paid ${p.title}. Your receipt is in Recent Purchases.`);
      }, PAY_MS);
    },
    toggleRenew: () => {
      if (ops) {
        void call(() => ops.setAutoRenew(!current.autoRenew));
        return;
      }
      setCurrent((c) => ({ ...c, autoRenew: !c.autoRenew }));
      toast(current.autoRenew ? `Your pass stays active until ${current.renews}, then stops.` : 'Auto-renew is back on.');
    },
    makePrimary: (id: string) => {
      if (ops) {
        setPayWith(id);
        void call(() => ops.makePrimary(id));
        return;
      }
      setMethods((list) => list.map((m) => ({ ...m, primary: m.id === id })));
      setPayWith(id);
      toast(`${method(id)?.label ?? 'That method'} is now your primary method`);
    },
    removeMethod: (id: string) => {
      if (ops) {
        void call(() => ops.removeMethod(id));
        return;
      }
      setMethods((list) => list.filter((m) => m.id !== id));
      if (payWith === id) setPayWith(methods.find((m) => m.primary && m.id !== id)?.id ?? null);
      toast(`${method(id)?.label ?? 'That method'} removed`);
    },
    addMethod: (m: Method) => {
      if (ops && m.kind !== 'card') {
        const kind = m.kind;
        void call(() => ops.addMethod(kind, m.sub)).then((ok) => {
          if (ok) {
            setDialog(held);
            setHeld(null);
          }
        });
        return;
      }
      setMethods((list) => [...list, m]);
      setDialog(held);
      setHeld(null);
      toast(`${m.label} added`);
    },
    phoneTab,
    setPhoneTab,
    toast,
    toastText,
  };
}
export type BillingState = ReturnType<typeof useBilling>;
