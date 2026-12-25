import {
  AVAILABLE_COMMAND_DESTINATIONS,
  buildVisibleCommandNav,
  COMMAND_NAV_ITEMS,
  MISSING_COMMAND_DESTINATIONS,
  resolveActiveCommandItem,
  searchCommandNav,
} from './command-navigation';
import {
  ensureCommandGroupExpanded,
  getCommandNavState,
  resetCommandNavState,
  setCommandActiveFlyout,
  setCommandSidebarCollapsed,
  setCommandSidebarScrollOffset,
  toggleCommandGroup,
} from './command-navigation-state';

describe('Authoritative Platform Admin navigation registry', () => {
  beforeEach(() => {
    resetCommandNavState();
  });

  it('enforces one canonical owner per available destination with zero duplicate hrefs or IDs', () => {
    const ids = new Set<string>();
    const hrefs = new Set<string>();
    const labels = new Set<string>();

    for (const item of COMMAND_NAV_ITEMS) {
      expect(ids.has(item.id)).toBe(false);
      ids.add(item.id);
    }

    for (const item of AVAILABLE_COMMAND_DESTINATIONS) {
      expect(hrefs.has(item.href)).toBe(false);
      hrefs.add(item.href);
      expect(labels.has(item.label)).toBe(false);
      labels.add(item.label);
    }
  });

  it('registers all 18 remaining missing destinations as unavailable and hides them by default in production', () => {
    expect(MISSING_COMMAND_DESTINATIONS).toHaveLength(18);
    for (const item of MISSING_COMMAND_DESTINATIONS) {
      expect(item.status).toBe('unavailable');
      expect(item.unavailableReason).toBeTruthy();
    }

    const treasury = resolveActiveCommandItem('/command/finance/treasury');
    expect(treasury?.item.id).toBe('finance-treasury');
    expect(treasury?.item.status).toBe('available');
    expect(treasury?.groupId).toBe('finance');

    const prodTree = buildVisibleCommandNav({ showUnavailable: false });
    const prodItems = [
      ...prodTree.topItems,
      ...prodTree.groups.flatMap((g) => g.items),
      ...prodTree.standaloneBottom,
      ...prodTree.utilityItems,
    ];
    expect(prodItems.every((i) => i.status === 'available')).toBe(true);
    // Users & Growth shows the pages it has; a group whose children are all unavailable (Commerce) is omitted.
    expect(prodTree.groups.find((g) => g.group.id === 'users-growth')?.items.map((i) => i.id)).toEqual(['users-management', 'users-engagement', 'users-retention', 'users-regions']);
    expect(prodTree.groups.some((g) => g.group.id === 'commerce')).toBe(false);

    // When development tracking enables unavailable items, they are present as disabled entries.
    const devTree = buildVisibleCommandNav({ showUnavailable: true });
    const devUnavailable = [
      ...devTree.topItems,
      ...devTree.groups.flatMap((g) => g.items),
      ...devTree.standaloneBottom,
      ...devTree.utilityItems,
    ].filter((i) => i.status === 'unavailable');
    expect(devUnavailable).toHaveLength(18);
  });

  it('never maps Platform Settings to Finance Integrations', () => {
    const settings = COMMAND_NAV_ITEMS.find((i) => i.id === 'platform-settings');
    expect(settings).toBeDefined();
    expect(settings?.href).toBe('/command/settings');
    expect(settings?.href).not.toBe('/command/finance/integrations');
    expect(settings?.status).toBe('unavailable');
  });

  it('keeps Home (/) and Executive Overview (/command/overview) distinct', () => {
    const home = resolveActiveCommandItem('/');
    const exec = resolveActiveCommandItem('/command/overview');
    expect(home?.item.id).toBe('command-home');
    expect(home?.item.label).toBe('Home');
    expect(exec?.item.id).toBe('executive-overview');
    expect(exec?.item.label).toBe('Executive Overview');
    expect(home?.item.id).not.toBe(exec?.item.id);
  });

  it('uses standardised labels and resolves historical aliases via search and fallback matching', () => {
    const ledger = resolveActiveCommandItem('/command/finance/accounting');
    expect(ledger?.item.label).toBe('General Ledger');
    expect(ledger?.groupId).toBe('finance');

    const reports = resolveActiveCommandItem('/command/finance/reports');
    expect(reports?.item.label).toBe('Financial Reports');

    const onboarding = resolveActiveCommandItem('/command/institutions');
    expect(onboarding?.item.label).toBe('Institutional Onboarding');
    expect(onboarding?.groupId).toBe('institutions');

    // Legacy FinDesk/CommandDesk labels still resolve cleanly to the single canonical item.
    expect(resolveActiveCommandItem(undefined, 'Finance', 'Accounting')?.item.id).toBe('finance-general-ledger');
    expect(resolveActiveCommandItem(undefined, 'Finance', 'Reports')?.item.id).toBe('finance-reports');
    expect(resolveActiveCommandItem(undefined, 'Institutions')?.item.id).toBe('institutions-onboarding');
    expect(resolveActiveCommandItem(undefined, 'Learning & Academic')?.item.id).toBe('learning-curriculum-review');
    expect(resolveActiveCommandItem(undefined, 'Trust & Safety')?.item.id).toBe('trust-hub');

    // Search supports historical aliases without duplicate results.
    const accountingHits = searchCommandNav('Accounting');
    expect(accountingHits.some((r) => r.item.id === 'finance-general-ledger')).toBe(true);
    const dashboardHits = searchCommandNav('Dashboard');
    expect(dashboardHits.some((r) => r.item.id === 'executive-overview')).toBe(true);
  });

  it('organises Finance into the 6 non-clickable subsections', () => {
    const tree = buildVisibleCommandNav({ showUnavailable: false });
    const finance = tree.groups.find((g) => g.group.id === 'finance');
    expect(finance?.subsections?.map((s) => s.subsection.label)).toEqual([
      'OVERVIEW',
      'BILLING & COLLECTIONS',
      'PAYMENTS & OBLIGATIONS',
      'ACCOUNTING',
      'PLANNING & REPORTING',
      'CONFIGURATION',
    ]);
  });

  it('enforces role-based permission filtering and omits empty restricted groups', () => {
    const restricted = buildVisibleCommandNav({
      may: (href) => href === '/' || href.startsWith('/command/security'),
    });
    expect(restricted.topItems.map((i) => i.id)).toEqual(['command-home']);
    expect(restricted.groups.map((g) => g.group.id)).toEqual(['security']);
    expect(searchCommandNav('Payroll', { may: (href) => href.startsWith('/command/security') })).toEqual([]);
  });

  it('manages independent group expansion, auto-expansion, collapsed rail, flyout, and scroll offset', () => {
    toggleCommandGroup('finance');
    expect(getCommandNavState().expandedGroups.finance).toBe(true);
    toggleCommandGroup('finance');
    expect(getCommandNavState().expandedGroups.finance).toBe(false);

    ensureCommandGroupExpanded('security');
    expect(getCommandNavState().expandedGroups.security).toBe(true);

    setCommandSidebarCollapsed(true);
    setCommandActiveFlyout('finance');
    expect(getCommandNavState().collapsed).toBe(true);
    expect(getCommandNavState().activeFlyoutGroup).toBe('finance');

    // Expanding clears any open flyout.
    setCommandSidebarCollapsed(false);
    expect(getCommandNavState().activeFlyoutGroup).toBeNull();

    setCommandSidebarScrollOffset(240);
    expect(getCommandNavState().scrollOffset).toBe(240);
  });
});
