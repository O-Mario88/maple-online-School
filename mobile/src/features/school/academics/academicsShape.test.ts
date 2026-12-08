import { deliveryClassRows, deliverySubjectRows, type SchoolDelivery } from '@/lib/curriculum/delivery';

import {
  ACADEMICS_QUICK_ACTIONS,
  ACADEMICS_TABLES,
  academicsAction,
  CO_CURRICULAR_SECTION,
  CO_CURRICULAR_TABLE,
  DELIVERY_CLASS_TABLE,
  DELIVERY_SECTION,
  DELIVERY_SUBJECT_TABLE,
} from './academicsShape';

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

describe('curriculum delivery on Academics (docs/curriculum-cbc.md 7e)', () => {
  const zero = { done: 0, of: 0 };
  const counts = {
    topics: zero, resourced: zero, resources: 0, own_resources: 0, lessons: 0, schemes: zero, scheme_weeks: zero, outcomes: zero,
    assessment: zero, outstanding: 0, integration: zero, projects: zero, practicals: zero, to_support: 0,
  };
  const school: SchoolDelivery = {
    classes: [{ class: { id: 1, name: 'S1' }, level_name: 'S1', subject_name: '', teacher: '', learners: 0, ...counts }],
    subjects: [{ subject: { id: 2, name: 'Biology' }, classes: 1, ...counts }],
  };

  test('its two tables are the section’s, read only, a column for each cell their rows draw', () => {
    expect(DELIVERY_CLASS_TABLE.key).toBe(DELIVERY_SECTION.key);
    expect(DELIVERY_SUBJECT_TABLE.key.startsWith(`${DELIVERY_SECTION.key}-`)).toBe(true);
    expect([...DELIVERY_CLASS_TABLE.actions, ...DELIVERY_SUBJECT_TABLE.actions]).toEqual([]);
    expect(DELIVERY_CLASS_TABLE.columns).toHaveLength(deliveryClassRows(school)[0].length);
    expect(DELIVERY_SUBJECT_TABLE.columns).toHaveLength(deliverySubjectRows(school)[0].length);
  });

  test('a class row opens its class; a subject row opens nothing, even where a class shares its name', () => {
    expect(DELIVERY_CLASS_TABLE.rowMenu).not.toBe(false);
    expect(DELIVERY_SUBJECT_TABLE.rowMenu).toBe(false);
  });
});
