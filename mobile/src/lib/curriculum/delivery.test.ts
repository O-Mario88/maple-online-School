import {
  deliveryClassNamed,
  deliveryClassRows,
  deliveryLines,
  deliverySubjectRows,
  ratio,
  schemeCell,
  share,
  topicLine,
  type DeliveryCounts,
  type SchoolDelivery,
  type TopicDelivery,
} from './delivery';

const counts = (over: Partial<DeliveryCounts> = {}): DeliveryCounts => ({
  topics: { done: 2, of: 3 },
  resourced: { done: 2, of: 3 },
  resources: 4,
  own_resources: 1,
  lessons: 2,
  schemes: { done: 1, of: 1 },
  scheme_weeks: { done: 1, of: 2 },
  outcomes: { done: 2, of: 3 },
  assessment: { done: 5, of: 12 },
  outstanding: 1,
  integration: { done: 1, of: 4 },
  projects: { done: 0, of: 0 },
  practicals: { done: 3, of: 4 },
  to_support: 3,
  ...over,
});

const school: SchoolDelivery = {
  classes: [
    { class: { id: 7, name: 'S1 East' }, level_name: 'S1', subject_name: '', teacher: 'Sarah N.', learners: 4, ...counts() },
    { class: { id: 8, name: 'S2 West' }, level_name: 'S2', subject_name: 'Mathematics', teacher: '', learners: 0, ...counts({ schemes: { done: 0, of: 1 } }) },
  ],
  subjects: [{ subject: { id: 9, name: 'Mathematics' }, classes: 2, ...counts({ schemes: { done: 1, of: 2 } }) }],
};

describe('curriculum delivery', () => {
  it('reads a count as done of the whole, and a share, with a dash where there is nothing to count', () => {
    expect(ratio({ done: 2, of: 3 })).toBe('2/3');
    expect(share({ done: 5, of: 12 })).toBe('42%');
    expect(ratio({ done: 0, of: 0 })).toBe('—');
    expect(share({ done: 0, of: 0 })).toBe('—');
  });

  it('says whether a class’s scheme of work is approved, and how many of a subject’s are', () => {
    expect(schemeCell({ done: 1, of: 1 })).toBe('Approved');
    expect(schemeCell({ done: 0, of: 1 })).toBe('Not approved');
    expect(schemeCell({ done: 1, of: 2 })).toBe('1/2 approved');
  });

  it('draws a row for each class, its name second so its menu can open it', () => {
    const rows = deliveryClassRows(school);
    expect(rows[0]).toEqual(['1', 'S1 East', 'Sarah N.', '2/3', '2/3', 'Approved', '2/3', '42%', '50%', '1', '3']);
    expect(rows[1][2]).toBe('No class teacher');
    expect(rows[1][5]).toBe('Not approved');
    expect(deliveryClassNamed(school, 'S2 West')).toBe(8);
    expect(deliveryClassNamed(school, 'Nowhere')).toBeUndefined();
    expect(deliveryClassNamed(undefined, 'S1 East')).toBeUndefined();
  });

  it('draws a row for each subject with its classes and each kind of hand-in', () => {
    expect(deliverySubjectRows(school)[0]).toEqual(['1', 'Mathematics', '2', '2/3', '2/3', '1/2 approved', '2/3', '42%', '25%', '—', '75%', '3']);
  });

  it('spells a class’s delivery out, line by line', () => {
    const lines = Object.fromEntries(deliveryLines(counts()).map((l) => [l.label, l.value]));
    expect(lines['Topics taught']).toBe('2 of 3 · 2 lessons held');
    expect(lines['Published resources']).toBe('4 on 2 of 3 topics · 1 the school’s own');
    expect(lines['Scheme of work']).toBe('Approved · 1 of 2 weeks reflected on');
    expect(lines['Learning outcomes assessed']).toBe('2 of 3');
    expect(lines['Continuous assessment']).toBe('5 of 12 learner outcomes assessed (42%)');
    expect(lines['Activities of Integration']).toBe('1 of 4 hand-ins');
    expect(lines.Projects).toBe('None set');
    expect(lines['Outstanding activities']).toBe('1 not handed in by everyone');
    expect(lines['Learners to support']).toBe('3');
  });

  it('reads a topic as taught, or not yet, with what it has', () => {
    const topic: TopicDelivery = {
      id: 10,
      name: 'Fractions',
      subject_name: 'Mathematics',
      taught: true,
      lessons: 2,
      resources: 3,
      own_resources: 1,
      scheme_weeks: { done: 0, of: 0 },
      outcomes: { done: 2, of: 2 },
    };
    expect(topicLine(topic)).toBe('Taught · 2 lessons held · 3 resources, 1 the school’s own · 2 of 2 outcomes assessed');
    expect(topicLine({ ...topic, taught: false, lessons: 0, resources: 0, own_resources: 0, scheme_weeks: { done: 0, of: 1 }, outcomes: { done: 0, of: 0 } })).toBe(
      'Not taught yet · planned in 1 scheme week · no resources yet',
    );
  });
});
