import { useState } from 'react';

import { type Cycle, CYCLES, planPrice } from '@/lib/billing';
import { formatMoney } from '@/lib/finance/fees';
import type { Picture } from '@/components/picture';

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
  date: string;
  method: string;
  icon: Picture;
}

/** Everything the page draws: the design's sample (mock/billing-hub.ts) or the API's (billing-from-api.ts). */
export interface Hub {
  learner: string;
  today: string;
  current: { plan: string; cycle: Cycle; renews: string; autoRenew: boolean };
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
  /** Buying or switching a pass and turning auto-renew off; absent until learners can do it on the API. */
  payPlan?: (plan: Plan['id'], cycle: Cycle, method: Method | undefined) => Promise<string>;
  setAutoRenew?: (on: boolean) => Promise<string>;
}

/** Said when a pass can't yet be bought or changed from this page. */
export const PLAN_CHANGES_SOON = 'Changing your pass from here opens soon. Your current pass is unchanged.';
export type PhoneTab = 'overview' | 'wallet' | 'history';

/** What is being paid for in the payment dialog. */
export type PayFor = { type: 'credits'; pack: number } | { type: 'plan'; plan: Plan['id']; cycle: Cycle };
export type Dialog = { kind: 'pay'; what: PayFor } | { kind: 'switch'; plan: Plan['id']; cycle: Cycle } | { kind: 'manage' } | { kind: 'compare' } | { kind: 'method' } | { kind: 'receipt'; id: string } | null;

const TOAST_MS = 2800;
/** A short pause so the payment feels like it is being confirmed with the provider. */
const PAY_MS = 1200;

/**
 * The Billing & Subscriptions page state. With ops (the live page) every button calls the API and the records
 * shown are the hub's; without (the design build on sample data) payments are simulated.
 */
export function useBilling(hub: Hub, ops?: BillingOps) {
  const [cycleTab, setCycleTab] = useState<Cycle>('monthly');
  const [pending, setPending] = useState<{ plan: Plan['id']; cycle: Cycle } | null>(null);
  const [sampleBalance, setBalance] = useState(hub.credits.balance);
  const [pack, setPack] = useState(1);
  const [sampleMethods, setMethods] = useState<readonly Method[]>(hub.methods);
  const [samplePurchases, setPurchases] = useState<readonly PurchaseRow[]>(hub.purchases);
  const [sampleCurrent, setCurrent] = useState(hub.current);
  const balance = ops ? hub.credits.balance : sampleBalance;
  const methods = ops ? hub.methods : sampleMethods;
  const purchases = ops ? hub.purchases : samplePurchases;
  const current = ops ? hub.current : sampleCurrent;
  const [dialog, setDialog] = useState<Dialog>(null);
  const [chosen, setPayWith] = useState<string | null>(null);
  const payWith = chosen && methods.some((m) => m.id === chosen) ? chosen : (methods.find((m) => m.primary)?.id ?? methods[0]?.id ?? '');
  const [paying, setPaying] = useState(false);
  const [phoneTab, setPhoneTab] = useState<PhoneTab>('overview');
  const [allPurchases, setAllPurchases] = useState(false);
  const [toastText, setToastText] = useState<string | null>(null);
  const toast = (m: string) => {
    setToastText(m);
    setTimeout(() => setToastText((t) => (t === m ? null : t)), TOAST_MS);
  };
  /** A pass's place in the list: the passes come cheapest first, so a lower place is a downgrade. */
  const rank = (id: Plan['id']) => hub.plans.findIndex((p) => p.id === id);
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
  const record = (title: string, amount: number, icon: Picture) =>
    setPurchases((list) => [{ id: `r-${1043 + list.length - hub.purchases.length}`, title, amount, date: hub.today, method: method(payWith)?.label ?? '', icon }, ...list]);

  return {
    hub,
    cycleTab,
    setCycleTab,
    current,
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
      if (!paying) setDialog(null);
    },
    /** Paying needs a saved method: without one, adding a number comes first. */
    open: (d: Dialog) => {
      if (d?.kind === 'pay' && methods.length === 0) {
        setDialog({ kind: 'method' });
        toast('Add a mobile money number to pay with first.');
        return;
      }
      setDialog(d);
    },
    /** Choosing a plan: an upgrade (or a longer cycle) is paid now; a downgrade waits for the renewal date. */
    choose: (id: Plan['id'], cycle: Cycle) => {
      if (id === current.plan && cycle === current.cycle) return;
      if (rank(id) < rank(current.plan)) setDialog({ kind: 'switch', plan: id, cycle });
      else if (methods.length === 0) {
        setDialog({ kind: 'method' });
        toast('Add a mobile money number to pay with first.');
      } else setDialog({ kind: 'pay', what: { type: 'plan', plan: id, cycle } });
    },
    confirmSwitch: (id: Plan['id'], cycle: Cycle) => {
      if (ops) {
        setDialog(null);
        void call(() => (ops.payPlan ? ops.payPlan(id, cycle, method(payWith)) : Promise.resolve(PLAN_CHANGES_SOON)));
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
          : () => (ops.payPlan ? ops.payPlan(what.plan, what.cycle, method(payWith)) : Promise.resolve(PLAN_CHANGES_SOON));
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
          setCurrent((c) => ({ ...c, plan: what.plan, cycle: what.cycle, autoRenew: true }));
          setPending(null);
        }
        setPaying(false);
        setDialog(null);
        toast(`Paid ${p.title}. Your receipt is in Recent Purchases.`);
      }, PAY_MS);
    },
    toggleRenew: () => {
      if (ops) {
        void call(() => (ops.setAutoRenew ? ops.setAutoRenew(!current.autoRenew) : Promise.resolve(PLAN_CHANGES_SOON)));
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
          if (ok) setDialog(null);
        });
        return;
      }
      setMethods((list) => [...list, m]);
      setDialog(null);
      toast(`${m.label} added`);
    },
    phoneTab,
    setPhoneTab,
    toast,
    toastText,
  };
}
export type BillingState = ReturnType<typeof useBilling>;
