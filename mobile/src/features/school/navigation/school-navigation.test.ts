import { canOpen, type Who } from '@/lib/access/roles';

import {
  AVAILABLE_SCHOOL_DESTINATIONS,
  buildVisibleSchoolNav,
  MISSING_SCHOOL_ADMIN_DESTINATIONS,
  MISSING_SCHOOL_NETWORK_DESTINATIONS,
  resolveActiveSchoolItem,
  SCHOOL_NAV_GROUPS,
  SCHOOL_NAV_ITEMS,
  schoolShellNavItems,
  searchSchoolNav,
  toSchoolFlatNav,
  toSchoolNavGroups,
} from './school-navigation';
import {
  ensureSchoolGroupExpanded,
  getSchoolNavState,
  hydrateSchoolNavState,
  resetSchoolNavState,
  setSchoolActiveFlyout,
  setSchoolSidebarCollapsed,
  setSchoolSidebarScrollOffset,
  toggleSchoolGroup,
} from './school-navigation-state';

describe('Institution Admin authoritative navigation registry', () => {
  beforeEach(() => {
    resetSchoolNavState();
  });

  it('guarantees one canonical owner per available destination with zero duplicate hrefs or IDs', () => {
    const ids = SCHOOL_NAV_ITEMS.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);

    const availableHrefs = AVAILABLE_SCHOOL_DESTINATIONS.map((i) => i.href);
    expect(new Set(availableHrefs).size).toBe(availableHrefs.length);

    const flat = toSchoolFlatNav();
    expect(new Set(flat.map((i) => i.href)).size).toBe(flat.length);

    const shell = schoolShellNavItems();
    expect(new Set(shell.map((i) => i.href)).size).toBe(shell.length);
  });

  it('follows how lessons are going on a page of the school’s own, and leaves the live page to learners (Edwin, 21 Dec 2026)', () => {
    expect(SCHOOL_NAV_ITEMS.map((i) => i.href)).not.toContain('/learn/live');
    expect(resolveActiveSchoolItem('/admin/lessons')?.item).toMatchObject({ id: 'school-lessons', label: 'Lessons', parent: 'academics', status: 'available' });
  });

  it('tracks all 5 remaining Institution Admin and 5 School Network candidate missing destinations without misleading links', () => {
    expect(MISSING_SCHOOL_ADMIN_DESTINATIONS).toHaveLength(5);
    expect(MISSING_SCHOOL_NETWORK_DESTINATIONS).toHaveLength(5);

    const prod = buildVisibleSchoolNav({ showUnavailable: false });
    const prodIds = [
      ...prod.topItems,
      ...prod.groups.flatMap((g) => g.items),
      ...prod.standaloneItems,
    ].map((i) => i.id);

    for (const missing of MISSING_SCHOOL_ADMIN_DESTINATIONS) {
      expect(missing.status).toBe('unavailable');
      expect(prodIds).not.toContain(missing.id);
    }

    // Misleading duplicate mappings must never exist on available destinations.
    const availableLabels = new Set(AVAILABLE_SCHOOL_DESTINATIONS.map((i) => i.label));
    expect(availableLabels.has('Students')).toBe(false);
    expect(availableLabels.has('Teachers')).toBe(false);
    expect(availableLabels.has('Classes')).toBe(false);
    expect(availableLabels.has('Accounts Receivable')).toBe(false);
    expect(availableLabels.has('Reports')).toBe(false);

    // Dedicated live modules now promoted to available with their own canonical routes.
    expect(resolveActiveSchoolItem('/admin/finance/expenses')?.item.id).toBe('school-expenses');
    expect(resolveActiveSchoolItem('/admin/finance/vendors')?.item.id).toBe('school-vendors');
    expect(resolveActiveSchoolItem('/admin/finance/payroll')?.item.id).toBe('school-payroll');
    expect(resolveActiveSchoolItem('/admin/counselling')?.item.id).toBe('school-counselling');

    // When showUnavailable is enabled (dev tracking), unavailable destinations appear disabled, never pointing at wrong routes.
    const dev = buildVisibleSchoolNav({ showUnavailable: true });
    const devItems = [...dev.topItems, ...dev.groups.flatMap((g) => g.items), ...dev.standaloneItems];
    const receivables = devItems.find((i) => i.id === 'school-accounts-receivable');
    expect(receivables?.status).toBe('unavailable');
    expect(receivables?.href).toBe('/admin/finance/receivables');
  });

  it('resolves canonical routes and historical aliases to a single active item and parent group', () => {
    expect(resolveActiveSchoolItem('/admin/academics')?.item.id).toBe('school-academics');
    expect(resolveActiveSchoolItem('/admin/academics')?.groupId).toBe('academics');

    expect(resolveActiveSchoolItem('/admin/finance/chart-of-accounts')?.item.id).toBe('school-chart-of-accounts');
    expect(resolveActiveSchoolItem('/admin/finance/chart-of-accounts')?.groupId).toBe('accounting');

    expect(resolveActiveSchoolItem('/admin/finance/journal-entries')?.item.id).toBe('school-journal-entries');
    expect(resolveActiveSchoolItem('/admin/finance/journal-entries')?.groupId).toBe('accounting');

    expect(resolveActiveSchoolItem(null, 'Accounting')?.item.id).toBe('school-accounting-overview');
    expect(resolveActiveSchoolItem(null, 'Academics')?.item.id).toBe('school-academics');
    expect(resolveActiveSchoolItem(null, 'Communication')?.item.id).toBe('school-messages');
    expect(resolveActiveSchoolItem(null, 'Accounting', 'Chart of Accounts')?.item.id).toBe('school-chart-of-accounts');
    expect(resolveActiveSchoolItem(null, 'Accounting', 'Journal Entries')?.item.id).toBe('school-journal-entries');
  });

  it('enforces identical role-based visibility across sidebar tree and search', () => {
    const librarian: Who = { portals: ['school', 'teacher'], schoolRoles: ['librarian'], institution: false, seesFinances: false };
    const may = (href: string) => canOpen(href, librarian);

    const visible = buildVisibleSchoolNav({ may, showUnavailable: false });
    const hrefs = [
      ...visible.topItems,
      ...visible.groups.flatMap((g) => g.items),
      ...visible.standaloneItems,
    ].map((i) => i.href);

    expect(hrefs).toContain('/admin/library');
    expect(hrefs).not.toContain('/admin/finance/fees');
    expect(hrefs).not.toContain('/admin/finance/accounting');
    expect(hrefs).not.toContain('/admin/settings');
    // Empty Finance and Accounting groups must be omitted cleanly.
    expect(visible.groups.some((g) => g.group.id === 'finance')).toBe(false);
    expect(visible.groups.some((g) => g.group.id === 'accounting')).toBe(false);

    // Search must also hide unauthorized destinations.
    expect(searchSchoolNav('Accounting', { may })).toEqual([]);
    expect(searchSchoolNav('Library', { may }).some((r) => r.item.id === 'school-library')).toBe(true);
  });

  it('projects grouped nav consistently with all 6 canonical groups', () => {
    const groups = toSchoolNavGroups();
    const groupLabels = groups.filter((g) => g.children?.length).map((g) => g.label);
    expect(groupLabels).toEqual(SCHOOL_NAV_GROUPS.map((g) => g.label));
  });

  it('supports independent group expand/collapse, auto-expand, collapsed rail, flyout, scroll offset, and server hydration', () => {
    expect(getSchoolNavState().collapsed).toBe(false);

    toggleSchoolGroup('accounting');
    expect(getSchoolNavState().expandedGroups['accounting']).toBe(true);

    toggleSchoolGroup('accounting');
    expect(getSchoolNavState().expandedGroups['accounting']).toBe(false);

    ensureSchoolGroupExpanded('academics');
    expect(getSchoolNavState().expandedGroups['academics']).toBe(true);

    setSchoolSidebarCollapsed(true);
    expect(getSchoolNavState().collapsed).toBe(true);

    setSchoolActiveFlyout('finance');
    expect(getSchoolNavState().activeFlyoutGroup).toBe('finance');

    setSchoolSidebarCollapsed(false);
    expect(getSchoolNavState().activeFlyoutGroup).toBeNull();

    setSchoolSidebarScrollOffset(240);
    expect(getSchoolNavState().scrollOffset).toBe(240);

    hydrateSchoolNavState(true, ['accounting', 'administration']);
    expect(getSchoolNavState().collapsed).toBe(true);
    expect(getSchoolNavState().expandedGroups['accounting']).toBe(true);
    expect(getSchoolNavState().expandedGroups['administration']).toBe(true);
    expect(getSchoolNavState().expandedGroups['academics']).toBe(true);
  });
});
