import { ACADEMICS_QUICK_ACTIONS, ACADEMICS_TABLES, academicsAction, CO_CURRICULAR_SECTION, CO_CURRICULAR_TABLE } from './academicsShape';

describe('what the Academics buttons do in a real build', () => {
  test('terms, years, grades and subjects open their forms', () => {
    expect(academicsAction('Add Term')).toBe('term');
    expect(academicsAction('New Academic Year')).toBe('term');
    expect(academicsAction('Add Grade')).toBe('grade');
    expect(academicsAction('Manage Matrix')).toBe('matrix');
    expect(academicsAction('Add Subject')).toBe('curriculum');
  });

  test('the co-curricular programme opens its sheet (docs/curriculum-ncdc.md N8a)', () => {
    expect(academicsAction('Manage Programme')).toBe('programme');
    expect(CO_CURRICULAR_TABLE.actions).toEqual(['Manage Programme']);
    expect(CO_CURRICULAR_TABLE.key).toBe(CO_CURRICULAR_SECTION.key);
  });

  test('anything the API has no form for yet is unavailable, never a toast', () => {
    expect(academicsAction('Add Campus')).toBeNull();
    expect(academicsAction('Import from Template')).toBeNull();
    expect(academicsAction('Edit Main Campus')).toBeNull();
  });

  test('every button the page draws is either wired or marked unavailable', () => {
    const labels = [...ACADEMICS_QUICK_ACTIONS.map((q) => q.label), ...ACADEMICS_TABLES.flatMap((t) => t.actions)];
    const wired = labels.filter((l) => academicsAction(l) !== null);
    expect(wired.length).toBeGreaterThan(0);
    expect(labels.length).toBeGreaterThan(wired.length);
  });
});
