import { fireEvent, render, screen, within } from '@testing-library/react-native';
import fs from 'node:fs';
import path from 'node:path';
import { StyleSheet } from 'react-native';

import { Maple, Radii } from '@/constants/maple';
import { plans } from '@/mock/access';

import { PricingDesk } from './PricingDesk';
import { PricingPhone } from './PricingPhone';

const pay = jest.fn();

let mockWidth = 1536;
jest.mock('@/lib/window-size', () => ({ useWindowDimensions: () => ({ width: mockWidth, height: 900 }) }));
jest.mock('@/components/shell/PageScroll', () => {
  const { ScrollView } = jest.requireActual('react-native');
  return { PageScroll: ScrollView };
});
jest.mock('./pricing-parts', () => {
  const actual = jest.requireActual('./pricing-parts');
  return { ...actual, usePricing: () => mockPricing() };
});

function mockPricing() {
  const { plans: all } = jest.requireActual('@/mock/access');
  return {
    copy: { pill: 'Free Trial', tone: 'blue', title: '13 days left of your free month', subtitle: 'Everything is open until 5 Jan 2027.' },
    plans: all.learner,
    school: false,
    currentId: undefined,
    pay,
    lengths: true,
    cycle: 'monthly',
    setCycle: jest.fn(),
    priceOf: (x: { monthly: number }) => ({ amount: `UGX ${x.monthly.toLocaleString('en-US')}`, unit: '/ month', note: null }),
    browseFree: jest.fn(),
    extension: jest.fn(),
    modeLabel: 'Continue in Learner Mode',
    freeCard: { title: 'The Free plan includes:', sub: 'Free · UGX 0 / month · with ads', items: [{ label: '5 video lessons a month', href: '/learn/lessons' }] },
    modeBody: 'Browse, explore and use free resources while you decide.',
    learner: true,
    brings: [{ label: 'Keep your progress', icon: 'chart' }],
    promises: [{ title: 'Instant Access', body: 'Unlock your plan immediately after payment.', icon: 'bolt' }],
    promisesPhone: [{ title: 'Secure payment', icon: 'shield' }],
    accepts: [],
  };
}

const SRC = path.resolve(__dirname, '../..');
const read = (file: string) => fs.readFileSync(path.join(SRC, file), 'utf8');
const flat = (el: { props: { style?: unknown } }) => StyleSheet.flatten(el.props.style as never) as Record<string, unknown>;

describe('the Plans page in the role’s own frame', () => {
  beforeEach(() => {
    pay.mockClear();
    mockWidth = 1536;
  });

  it('draws no top bar or menu of its own on a laptop: the frame around it has them', async () => {
    await render(<PricingDesk />);
    expect(screen.queryByLabelText('Main menu')).toBeNull();
    expect(screen.queryByText('Global Online School')).toBeNull();
    expect(screen.queryByText(/Search subjects, lessons/)).toBeNull();
    expect(screen.getByRole('header', { name: '13 days left of your free month' })).toBeTruthy();
  });

  it("writes its title and words at the standard's sizes, not a drawing shrunk to the window", async () => {
    await render(<PricingDesk />);
    const title = flat(screen.getByRole('header', { name: '13 days left of your free month' }));
    expect(title.fontSize).toBe(32);
    expect(flat(screen.getByText('Recorded lessons (all subjects)')).fontSize).toBe(12.5);
    expect(read('features/access/PricingDesk.tsx')).not.toMatch(/RefScale/);
    expect(read('features/access/PricingPhone.tsx')).not.toMatch(/RefScale/);
    expect(read('features/access/PlanCards.tsx')).not.toMatch(/RefScale/);
  });

  it("draws each plan as the standard's card: white, its border, 16 corners, no shadow", async () => {
    await render(<PricingDesk />);
    const card = flat(screen.getByLabelText('Basic plan'));
    expect(card.backgroundColor).toBe(Maple.surface);
    expect(card.borderColor).toBe(Maple.border);
    expect(card.borderRadius).toBe(Radii.card);
    expect(card.shadowOpacity).toBeUndefined();
    const popular = flat(screen.getByLabelText('Pro Study Pass plan'));
    expect(popular.borderColor).toBe(Maple.warning);
  });

  it('pays for the plan whose button is pressed', async () => {
    await render(<PricingDesk />);
    fireEvent.press(screen.getByRole('button', { name: 'Choose Pro Study Pass' }));
    expect(pay).toHaveBeenCalledWith('pro');
    expect(plans.learner).toHaveLength(3);
  });

  // Edwin, 2 January 2027: "can you make sure those cards remain exactly the same on mobile but placed below each other".
  it('on a phone draws the same cards one below the other, each with its own button', async () => {
    const texts = (plan: string) => within(screen.getByLabelText(`${plan} plan`)).getAllByText(/./).map((t) => [t.props.children, flat(t).fontSize]);
    const names = plans.learner.map((x) => x.name);
    await render(<PricingDesk />);
    const laptop = names.map(texts);
    await screen.unmount();
    mockWidth = 390;
    await render(<PricingPhone />);
    expect(screen.queryByText('Global Online School')).toBeNull();
    expect(flat(screen.getByRole('header', { name: '13 days left of your free month' })).fontSize).toBe(27);
    expect(names.map(texts)).toEqual(laptop);
    expect(screen.queryByRole('radio')).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Choose Basic' }));
    expect(pay).toHaveBeenCalledWith('basic');
    expect(screen.getByText('The Free plan includes:')).toBeTruthy();
  });

  it("is on the standard's ground with its border colour", () => {
    const parts = read('features/access/pricing-parts.tsx');
    expect(parts).toMatch(/canvas: Maple\.canvas/);
    expect(parts).toMatch(/line: Maple\.border/);
    for (const file of ['features/access/PricingDesk.tsx', 'features/access/PricingPhone.tsx']) {
      expect(read(file)).not.toMatch(/Maple\.blueSelected/);
    }
  });

  it('is no longer a page the app shell steps aside for', () => {
    const shell = read('components/shell/AppShell.tsx');
    expect(shell).not.toMatch(/pageOwnsFrame = [^;]*pricingPage/);
  });
});
