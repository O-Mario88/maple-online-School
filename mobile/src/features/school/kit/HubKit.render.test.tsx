/**
 * The title of the school's growth pages (Admissions, Growth, School Profile, Subscription) is the Accounting
 * page's title, the design standard (Edwin, 23 Dec 2026): 32 on a laptop and 27 on a phone, with no icon tile
 * pushing it in from the page's left edge.
 */
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { NAVY } from '@/features/portal/tokens';

import { HubHeader } from './HubKit';

function titleStyle(name: string) {
  return StyleSheet.flatten(screen.getByRole('header', { name }).props.style) as Record<string, unknown>;
}

describe('HubHeader', () => {
  it("draws the title at the standard's 32 on a laptop, as the first thing in the header", async () => {
    await render(<HubHeader title="Admissions & Leads" subtitle="Manage inquiries" />);
    expect(titleStyle('Admissions & Leads')).toMatchObject({ fontSize: 32, fontWeight: '800', letterSpacing: -0.6, color: NAVY });
    // Nothing is drawn before the title: the icon tile is gone.
    const header = screen.toJSON() as { children: { children: { children: unknown[] }[] }[] };
    expect(JSON.stringify(header)).not.toContain('"borderRadius":12');
  });

  it("draws it at the standard's 27 on a phone", async () => {
    await render(<HubHeader title="School Growth" subtitle="Your visibility" phone />);
    expect(titleStyle('School Growth')).toMatchObject({ fontSize: 27, fontWeight: '800' });
  });

  it('is the one page title a screen reader lists first', async () => {
    await render(<HubHeader title="Subscription & Billing" subtitle="Manage your plan" />);
    expect(screen.getByRole('header', { name: 'Subscription & Billing' }).props['aria-level']).toBe(1);
  });
});
