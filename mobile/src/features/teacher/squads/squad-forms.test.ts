/** Creating a squad and grouping a class: what must be there first, and that a proposal keeps every learner once. */
import { mock } from '@/mock';

import { groupsProblem, moved, newSquadProblem, type NewSquad, sharesOf, sizeTyped } from './squad-forms';
import { proposeGroups, sampleView } from './squads-sample';

const { roster } = sampleView(mock.teacher.studySquads);
const GOOD: NewSquad = {
  name: 'Profit Checkers',
  description: '',
  topic: roster.topics[0].name,
  outcomes: [roster.topics[0].outcomes[0]],
  objective: 'Explain percentage profit to one another.',
  max: 5,
  learners: roster.learners.slice(0, 4).map((l) => l.id),
  start: '2027-01-05',
  end: '2027-02-05',
  coModerator: '',
  rules: roster.rules,
  video: false,
  groupWork: true,
};

describe('a new squad', () => {
  it('is ready when it has a purpose, learners, dates and rules', () => {
    expect(newSquadProblem(GOOD, ['Algebra Lab'])).toBe('');
    expect(newSquadProblem({ ...GOOD, end: '' }, [])).toBe('');
  });

  it.each([
    [{ name: ' ' }, 'Give the squad a name.'],
    [{ name: 'algebra lab' }, 'There is already a squad called algebra lab.'],
    [{ topic: '' }, 'Choose the topic the squad studies.'],
    [{ outcomes: [] }, 'Choose at least one learning outcome.'],
    [{ objective: '' }, 'Say what the squad is for.'],
    [{ max: null }, 'A squad has from 2 to 12 learners.'],
    [{ learners: ['learner-1'] }, 'Choose at least 2 learners.'],
    [{ max: 3 }, 'Choose at most 3 learners, or raise the maximum.'],
    [{ start: '' }, 'Give the day the squad starts.'],
    [{ end: '2027-01-05' }, 'The squad ends after it starts.'],
    [{ rules: '' }, 'Write the discussion rules.'],
  ])('asks for what is missing: %j', (change, says) => {
    expect(newSquadProblem({ ...GOOD, ...change }, ['Algebra Lab'])).toBe(says);
  });

  it('reads a size only between two and twelve', () => {
    expect([sizeTyped('5'), sizeTyped('1'), sizeTyped('13'), sizeTyped('5.5'), sizeTyped('')]).toEqual([5, null, null, null, null]);
  });
});

describe('grouping a class', () => {
  it('shares learners out evenly and never over the size', () => {
    expect(sharesOf(11, 5)).toEqual([4, 4, 3]);
    expect(sharesOf(10, 5)).toEqual([5, 5]);
    expect(sharesOf(0, 5)).toEqual([]);
  });

  it.each(['random', 'mixed', 'gaps', 'project', 'revision', 'recommended'] as const)('proposes every learner once by %s', (method) => {
    const groups = proposeGroups(roster, method, 'Fractions', 5);

    expect(groups.flatMap((g) => g.learners).sort()).toEqual(roster.learners.map((l) => l.id).sort());
    expect(groups.every((g) => g.topic === 'Fractions')).toBe(true);
    expect(groupsProblem(groups, 5, [])).toBe('');
  });

  it('moves a learner, and says when a squad is too small, too full or named twice', () => {
    const groups = [
      { name: 'Group 1', topic: 'Fractions', why: '', learners: ['a', 'b'] },
      { name: 'Group 2', topic: 'Fractions', why: '', learners: ['c', 'd'] },
    ];
    const after = moved(groups, 'a', 1);

    expect(after.map((g) => g.learners)).toEqual([['b'], ['c', 'd', 'a']]);
    expect(groupsProblem(after, 5, [])).toBe('Group 1 needs at least 2 learners.');
    expect(groupsProblem([{ ...after[1] }], 2, [])).toBe('Group 2 has more than 2 learners.');
    expect(groupsProblem([groups[0], { ...groups[1], name: 'group 1' }], 5, [])).toBe('There is already a squad called group 1.');
    expect(groupsProblem(groups, 5, ['Group 2'])).toBe('There is already a squad called Group 2.');
  });
});
