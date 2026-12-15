import { useState } from 'react';

import { type Cycle, CYCLES, planPrice } from '@/lib/billing';
import type { MockData } from '@/mock';

export type Hub = MockData['learner']['billingHub'];
export type Plan = Hub['plans'][number];
export type Method = Hub['methods'][number];
export type PurchaseRow = Hub['purchases'][number];
export type PhoneTab = 'overview' | 'wallet' | 'history';

/** What is being paid for in the payment dialog. */
export type PayFor = { type: 'credits'; pack: number } | { type: 'plan'; plan: Plan['id']; cycle: Cycle };
export type Dialog =
  | { kind: 'pay'; what: PayFor }
  | { kind: 'switch'; plan: Plan['id']; cycle: Cycle }
  | { kind: 'manage' }
  | { kind: 'compare' }
  | { kind: 'method' }
  | { kind: 'receipt'; id: string }
  | null;

export interface BillingLiveActions {
  sandbox: boolean;
  pending: { plan: Plan['id']; cycle: Cycle } | null;
  spendBars?: readonly { label: string; pass: number; credits: number }[];
  pay: (what: PayFor, methodId: string) => Promise<void>;
  confirmSwitch: (plan: Plan['id'], cycle: Cycle) => Promise<void>;
  toggleRenew: (next: boolean) => Promise<void>;
  toggleAuto: (next: boolean) => Promise<void>;
  addMethod: (kind: 'mtn' | 'airtel', phone: string) => Promise<void>;
  makePrimary: (id: string) => Promise<void>;
  removeMethod: (id: string) => Promise<void>;
}

const TOAST_MS = 2800;
/** A short pause so simulated design-mode payments feel realistic. */
const PAY_MS = 1200;
const RANK: Record<Plan['id'], number> = { basic: 0, pro: 1, premium: 2 };

/** The Billing & Subscriptions page state. Runs on the Go API when `live` is provided, or simulates in design builds. */
export function useBilling(hub: Hub, live?: BillingLiveActions) {
  const [cycleTab, setCycleTab] = useState<Cycle>('monthly');
  const [localCurrent, setLocalCurrent] = useState(hub.current);
  const [localPending, setLocalPending] = useState<{ plan: Plan['id']; cycle: Cycle } | null>(null);
  const [localBalance, setLocalBalance] = useState(hub.credits.balance);
  const [pack, setPack] = useState(1);
  const [localAuto, setLocalAuto] = useState(hub.credits.auto.on);
  const [localMethods, setLocalMethods] = useState<readonly Method[]>(hub.methods);
  const [localPurchases, setLocalPurchases] = useState<readonly PurchaseRow[]>(hub.purchases);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [selectedPayWith, setSelectedPayWith] = useState(
    hub.methods.find((m) => m.primary)?.id ?? hub.methods[0]?.id ?? '',
  );
  const [paying, setPaying] = useState(false);
  const [phoneTab, setPhoneTab] = useState<PhoneTab>('overview');
  const [allPurchases, setAllPurchases] = useState(false);
  const [toastText, setToastText] = useState<string | null>(null);

  const current = live ? hub.current : localCurrent;
  const pending = live ? live.pending : localPending;
  const balance = live ? hub.credits.balance : localBalance;
  const auto = live ? hub.credits.auto.on : localAuto;
  const methods = live ? hub.methods : localMethods;
  const purchases = live ? hub.purchases : localPurchases;
  const payWith =
    selectedPayWith && methods.some((m) => m.id === selectedPayWith)
      ? selectedPayWith
      : (methods.find((m) => m.primary)?.id ?? methods[0]?.id ?? '');

  const toast = (m: string) => {
    setToastText(m);
    setTimeout(() => setToastText((t) => (t === m ? null : t)), TOAST_MS);
  };
  const plan = (id: Plan['id']) => hub.plans.find((p) => p.id === id) ?? hub.plans[1] ?? hub.plans[0];
  const method = (id: string): Method | undefined => methods.find((m) => m.id === id) ?? methods[0];
  const priceOf = (what: PayFor) => {
    if (what.type === 'credits') {
      const selected = hub.credits.packs[what.pack] ?? hub.credits.packs[0];
      return { title: `${selected.credits} Tutoring Credits`, amount: selected.price, icon: hub.icons.credits };
    }
    const p = plan(what.plan);
    return { title: `${p.name} (${CYCLES[what.cycle].label})`, amount: planPrice(p.monthly, what.cycle).total, icon: hub.icons.pass };
  };
  const record = (title: string, amount: number, icon: number) =>
    setLocalPurchases((list) => [{ id: `r-${1043 + list.length - hub.purchases.length}`, title, amount, date: hub.today, method: method(payWith)?.label ?? 'Mobile Money', icon }, ...list]);

  return {
    hub,
    isLive: Boolean(live),
    sandbox: live?.sandbox ?? false,
    spendBars: live?.spendBars,
    cycleTab,
    setCycleTab,
    current,
    currentPlan: plan(current.plan),
    pending,
    plan,
    balance,
    pack,
    setPack,
    auto,
    toggleAuto: () => {
      const next = !auto;
      if (live) {
        void live
          .toggleAuto(next)
          .then(() =>
            toast(next ? `Auto Top-Up is on: we'll add ${hub.credits.auto.add} credits when you drop below ${hub.credits.auto.below}` : 'Auto Top-Up is off'),
          )
          .catch((e: Error) => toast(e.message || 'Could not update Auto Top-Up.'));
        return;
      }
      setLocalAuto(next);
      toast(next ? `Auto Top-Up is on: we'll add ${hub.credits.auto.add} credits when you drop below ${hub.credits.auto.below}` : 'Auto Top-Up is off');
    },
    methods,
    method,
    allPurchasesList: purchases,
    purchases: allPurchases ? purchases : purchases.slice(0, 5),
    allPurchases,
    toggleAllPurchases: () => setAllPurchases(!allPurchases),
    purchase: (id: string) => purchases.find((p) => p.id === id),
    dialog,
    close: () => {
      if (!paying) setDialog(null);
    },
    open: setDialog,
    /** Choosing a plan: an upgrade (or a longer cycle) is paid now; a downgrade waits for the renewal date. */
    choose: (id: Plan['id'], cycle: Cycle) => {
      if (id === current.plan && cycle === current.cycle) return;
      if (RANK[id] < RANK[current.plan]) setDialog({ kind: 'switch', plan: id, cycle });
      else setDialog({ kind: 'pay', what: { type: 'plan', plan: id, cycle } });
    },
    confirmSwitch: (id: Plan['id'], cycle: Cycle) => {
      if (live) {
        setPaying(true);
        void live
          .confirmSwitch(id, cycle)
          .then(() => {
            setDialog(null);
            toast(`${plan(id).name} starts on ${current.renews}. No charge today.`);
          })
          .catch((e: Error) => toast(e.message || 'Could not schedule plan change.'))
          .finally(() => setPaying(false));
        return;
      }
      setLocalPending({ plan: id, cycle });
      setDialog(null);
      toast(`${plan(id).name} starts on ${current.renews}. No charge today.`);
    },
    priceOf,
    payWith,
    setPayWith: setSelectedPayWith,
    paying,
    pay: (what: PayFor) => {
      const p = priceOf(what);
      if (live) {
        const chosen = method(payWith);
        if (!chosen) {
          toast('Add a payment method first.');
          setDialog({ kind: 'method' });
          return;
        }
        setPaying(true);
        void live
          .pay(what, chosen.id)
          .then(() => {
            setDialog(null);
            toast(`Paid ${p.title}. Your receipt is in Recent Purchases.`);
          })
          .catch((e: Error) => toast(e.message || 'Payment failed.'))
          .finally(() => setPaying(false));
        return;
      }
      setPaying(true);
      setTimeout(() => {
        record(p.title, p.amount, p.icon);
        if (what.type === 'credits') setLocalBalance((b) => b + hub.credits.packs[what.pack].credits);
        else {
          setLocalCurrent((c) => ({ ...c, plan: what.plan, cycle: what.cycle, autoRenew: true }));
          setLocalPending(null);
        }
        setPaying(false);
        setDialog(null);
        toast(`Paid ${p.title}. Your receipt is in Recent Purchases.`);
      }, PAY_MS);
    },
    toggleRenew: () => {
      const next = !current.autoRenew;
      if (live) {
        void live
          .toggleRenew(next)
          .then(() => toast(next ? 'Auto-renew is back on.' : `Your pass stays active until ${current.renews}, then stops.`))
          .catch((e: Error) => toast(e.message || 'Could not update auto-renew.'));
        return;
      }
      setLocalCurrent((c) => ({ ...c, autoRenew: next }));
      toast(next ? 'Auto-renew is back on.' : `Your pass stays active until ${current.renews}, then stops.`);
    },
    makePrimary: (id: string) => {
      const label = method(id)?.label ?? 'Method';
      if (live) {
        void live
          .makePrimary(id)
          .then(() => {
            setSelectedPayWith(id);
            toast(`${label} is now your primary method`);
          })
          .catch((e: Error) => toast(e.message || 'Could not update primary method.'));
        return;
      }
      setLocalMethods((list) => list.map((m) => ({ ...m, primary: m.id === id })));
      setSelectedPayWith(id);
      toast(`${label} is now your primary method`);
    },
    removeMethod: (id: string) => {
      const label = method(id)?.label ?? 'Method';
      if (live) {
        void live
          .removeMethod(id)
          .then(() => toast(`${label} removed`))
          .catch((e: Error) => toast(e.message || 'Could not remove payment method.'));
        return;
      }
      setLocalMethods((list) => list.filter((m) => m.id !== id));
      if (payWith === id) setSelectedPayWith(methods.find((m) => m.primary && m.id !== id)?.id ?? methods[0]?.id ?? '');
      toast(`${label} removed`);
    },
    addMethod: (m: Method) => {
      if (live && (m.kind === 'mtn' || m.kind === 'airtel')) {
        setPaying(true);
        void live
          .addMethod(m.kind, m.sub)
          .then(() => {
            setDialog(null);
            toast(`${m.label} added`);
          })
          .catch((e: Error) => toast(e.message || 'Could not save payment method.'))
          .finally(() => setPaying(false));
        return;
      }
      setLocalMethods((list) => [...list, m]);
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
