import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { Cycle } from '@/lib/billing';
import { billingHub } from '@/mock/billing-hub';

import { CurrentPlan, Plans } from './BillingCards';
import { BillingDialogs } from './BillingDialogs';
import { type BillingOps, type Hub, useBilling } from './useBilling';

const payPlan = jest.fn(async () => 'Approve the prompt.');
const addMethod = jest.fn(async () => 'MTN Mobile Money added');
const ops = { payPlan, addMethod } as unknown as BillingOps;

function Page({ hub, live = true, wanted, cycle }: { hub: Hub; live?: boolean; wanted?: string; cycle?: Cycle }) {
  const s = useBilling(hub, live ? ops : undefined, wanted, cycle);
  return (
    <>
      <CurrentPlan s={s} />
      <Plans s={s} />
      <BillingDialogs s={s} />
    </>
  );
}

const hub: Hub = billingHub;
const standing = (current: Partial<Hub['current']>): Hub => ({ ...hub, current: { ...hub.current, ...current } });

// Faults A59 and A60: "No charge today" before a charge, a pass that could not be bought once the month had ended, and
// "no real payment is made" under a real payment.
describe('paying for a pass on Billing', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    payPlan.mockClear();
  });
  afterEach(() => jest.useRealTimers());

  it('sells every pass once the free month has ended, and says what is charged', async () => {
    await render(<Page hub={standing({ plan: '', standing: 'ended', renews: '1 Dec 2026', autoRenew: false })} />);
    expect(screen.getByText('Ended on 1 Dec 2026')).toBeTruthy();
    expect(screen.getByText('Your free month')).toBeTruthy();
    expect(screen.queryByText('Current Plan')).toBeNull();
    const choose = screen.getAllByText('Choose Plan');
    expect(choose).toHaveLength(hub.plans.length);
    for (const button of choose) {
      await fireEvent.press(button);
      expect(screen.getByText('Confirm Payment')).toBeTruthy();
      expect(screen.queryByText('No charge today.')).toBeNull();
      expect(screen.queryByText(/no real payment is made/)).toBeNull();
      await fireEvent.press(screen.getByLabelText('Close'));
    }
  });

  it('keeps a cheaper pass for the renewal date only while days are paid for', async () => {
    await render(<Page hub={hub} />);
    await fireEvent.press(screen.getAllByText('Choose Plan')[0]);
    expect(screen.getByText('No charge today.')).toBeTruthy();
  });

  it('opens the payment for the plan chosen on the Plans page', async () => {
    await render(<Page hub={standing({ plan: '', standing: 'trial' })} wanted="pro" />);
    await fireEvent.press(screen.getByText(/^Pay UGX/));
    await act(async () => {
      await jest.runAllTimersAsync();
    });
    expect(payPlan).toHaveBeenCalledWith('pro', 'monthly', expect.anything());
  });

  it('pays for the length chosen on the Plans page, and says the free days are kept', async () => {
    await render(<Page hub={standing({ plan: '', standing: 'trial', renews: '5 Jan 2027' })} wanted="basic" cycle="annual" />);
    expect(screen.getByText('Your free days are kept: the time you pay for starts on 5 Jan 2027.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Pay UGX 576,000'));
    await act(async () => {
      await jest.runAllTimersAsync();
    });
    expect(payPlan).toHaveBeenCalledWith('basic', 'annual', expect.anything());
  });

  // Edwin, 2 January 2027: "the paying number can be any number. so the learners or whoever is paying can enter the phone
  // number then confirm payment".
  const number = () => screen.getByLabelText('Phone number that pays');
  const settle = () =>
    act(async () => {
      await jest.runAllTimersAsync();
    });

  it('takes any MTN or Airtel number, with none saved first', async () => {
    await render(<Page hub={{ ...standing({ plan: '', standing: 'ended' }), methods: [] }} wanted="pro" />);
    expect(screen.getByText('Confirm Payment')).toBeTruthy();
    await fireEvent.changeText(number(), '0701 000 333');
    expect(screen.getByText(/We'll send a prompt to \+256 701 000 333/)).toBeTruthy();
    await fireEvent.press(screen.getByText(/^Pay UGX/));
    await settle();
    expect(payPlan).toHaveBeenCalledWith('pro', 'monthly', expect.objectContaining({ kind: 'airtel', sub: '+256 701 000 333' }));
    expect(addMethod).not.toHaveBeenCalled();
  });

  it('starts with the saved number, which whoever pays may change', async () => {
    await render(<Page hub={standing({ plan: '', standing: 'ended' })} wanted="pro" />);
    expect(number().props.value).toBe('0772 123 456');
    await fireEvent.changeText(number(), '0785000444');
    await fireEvent.press(screen.getByText(/^Pay UGX/));
    await settle();
    expect(payPlan).toHaveBeenCalledWith('pro', 'monthly', expect.objectContaining({ kind: 'mtn', sub: '+256 785 000 444' }));
  });

  it('says what is wrong with a number no network has, and asks nobody', async () => {
    await render(<Page hub={{ ...standing({ plan: '', standing: 'ended' }), methods: [] }} wanted="pro" />);
    await fireEvent.press(screen.getByText(/^Pay UGX/));
    expect(screen.getByText('Type the phone number that pays.')).toBeTruthy();
    await fireEvent.changeText(number(), '0312 000 222');
    await fireEvent.press(screen.getByText(/^Pay UGX/));
    await settle();
    expect(screen.getByText('Enter an MTN or Airtel number, e.g. 0772 123 456.')).toBeTruthy();
    expect(payPlan).not.toHaveBeenCalled();
  });

  it('says the design build takes no money, in the design build only', async () => {
    await render(<Page hub={standing({ standing: 'ended' })} live={false} wanted="pro" />);
    expect(screen.getByText(/no real payment is made/)).toBeTruthy();
  });
});
