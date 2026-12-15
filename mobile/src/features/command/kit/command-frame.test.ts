/**
 * The Command frame's unread counts (the Trust tab's badge on phones, the Verification Queue count in the sidebar)
 * are the design's sample figures: design builds show them, and a real build never shows them as if they were Maple's.
 */
import { cmdNav, commandTabs } from './CommandFrame';

describe('the Command frame’s counts', () => {
  it('shows the sample’s Trust badge in a design build only', () => {
    expect(commandTabs('/command/finance/invoices', true).find((t) => t.label === 'Trust')?.badge).toBe(47);
    expect(commandTabs('/command/finance/invoices', false).find((t) => t.label === 'Trust')?.badge).toBeUndefined();
  });

  it('shows the sample’s Trust & Safety count in a design build only', () => {
    const counts = (design: boolean) =>
      cmdNav(design)
        .flatMap((g) => g.children ?? [])
        .map((c) => c.count)
        .filter((n) => n !== undefined);
    expect(counts(true)).toEqual([47]);
    expect(counts(false)).toEqual([]);
  });
});
