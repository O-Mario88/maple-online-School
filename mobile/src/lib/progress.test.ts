import { bandOf, leafLabel, leafNameLines, leafState, nextMilestone, overall, type SkillTree, topicState, treeCounts } from './progress';

const tree: SkillTree = {
  root: { id: 'root', name: 'Numbers', done: 8, total: 8, percent: 98 },
  topics: [
    {
      id: 'fractions',
      name: 'Fractions',
      done: 6,
      total: 6,
      percent: 88,
      prereq: ['root'],
      leaves: [
        { id: 'equiv', name: 'Equivalent', percent: 100 },
        { id: 'word', name: 'Word Problems', percent: 45 },
      ],
    },
    {
      id: 'percent',
      name: 'Percentages',
      done: 4,
      total: 6,
      percent: 55,
      prereq: ['root'],
      leaves: [
        { id: 'calc', name: 'Calculations', percent: 72 },
        { id: 'real', name: 'Real-life', percent: null, after: 'calc' },
      ],
    },
    { id: 'ratio', name: 'Ratio', done: 3, total: 6, percent: 22, prereq: ['root'], leaves: [{ id: 'scale', name: 'Scale', percent: null }] },
    { id: 'algebra', name: 'Algebra Basics', done: 0, total: 8, percent: 40, prereq: ['root', 'percent'], leaves: [{ id: 'expr', name: 'Expressions', percent: null }] },
  ],
};
const topic = (id: string) => tree.topics.find((t) => t.id === id)!;

describe('bandOf', () => {
  it('colours a mastery percentage on the six-band scale, from green to red', () => {
    expect([100, 95, 94, 70, 69, 50, 49, 30, 29, 0].map(bandOf)).toEqual([
      'mastered',
      'mastered',
      'almost',
      'almost',
      'developing',
      'developing',
      'review',
      'review',
      'struggling',
      'struggling',
    ]);
  });

  it('is not started when there is no percentage yet', () => {
    expect(bandOf(null)).toBe('notStarted');
  });
});

describe('topicState', () => {
  it("colours an open topic by its mastery percentage", () => {
    expect(topicState(tree, 'root')).toBe('mastered');
    expect(topicState(tree, 'fractions')).toBe('almost');
    expect(topicState(tree, 'percent')).toBe('developing');
    expect(topicState(tree, 'ratio')).toBe('struggling');
  });

  it('stays locked until every skill of each prerequisite is mastered, whatever its percentage', () => {
    expect(topicState(tree, 'algebra')).toBe('locked');
    expect(topicState(tree, 'advanced')).toBe('locked');
  });
});

describe('leafState', () => {
  it('colours a key skill by its own percentage, grey before it is started', () => {
    expect(leafState(tree, topic('fractions'), topic('fractions').leaves[0])).toBe('mastered');
    expect(leafState(tree, topic('fractions'), topic('fractions').leaves[1])).toBe('review');
    expect(leafState(tree, topic('percent'), topic('percent').leaves[0])).toBe('almost');
    expect(leafState(tree, topic('ratio'), topic('ratio').leaves[0])).toBe('notStarted');
  });

  it('locks a skill that comes after one not yet mastered, or whose topic is locked', () => {
    expect(leafState(tree, topic('percent'), topic('percent').leaves[1])).toBe('locked');
    expect(leafState(tree, topic('algebra'), topic('algebra').leaves[0])).toBe('locked');
  });
});

describe('learning outcomes as key skills', () => {
  const outcomes: SkillTree['topics'][number] = {
    id: 'outcomes',
    name: 'Outcomes',
    done: 0,
    total: 3,
    percent: 60,
    prereq: ['root'],
    leaves: [
      { id: 'o1', name: 'Name fractions', percent: null, level: 'demonstrating' },
      { id: 'o2', name: 'Compare fractions', percent: null, level: 'developing' },
      { id: 'o3', name: 'Share fairly', percent: null, level: 'further_practice' },
      { id: 'o4', name: 'Order fractions', percent: null },
    ],
  };
  const withOutcomes: SkillTree = { ...tree, topics: [outcomes] };

  it('colours an outcome by the CBC level its teacher recorded: green, amber, red, and grey until assessed', () => {
    expect(outcomes.leaves.map((l) => leafState(withOutcomes, outcomes, l))).toEqual(['mastered', 'developing', 'struggling', 'notStarted']);
  });

  it('labels an outcome with its level rather than a percentage, which a level does not have', () => {
    expect(outcomes.leaves.map(leafLabel)).toEqual(['Demonstrating', 'Developing', 'Further practice', '–']);
    expect(leafLabel({ id: 'x', name: 'X', percent: 72.4 })).toBe('72%');
  });

  // A level is a word, so the skill's name gives up a line to keep both inside a small box (Edwin, 17 Dec 2026).
  it('gives a skill name two lines beside a level and three beside a percentage', () => {
    expect(outcomes.leaves.map(leafNameLines)).toEqual([2, 2, 2, 3]);
    expect(leafNameLines({ id: 'x', name: 'X', percent: 72.4 })).toBe(3);
  });
});

describe('treeCounts', () => {
  it('counts every node on the map by state', () => {
    expect(treeCounts(tree)).toEqual({ mastered: 2, almost: 2, developing: 1, review: 1, struggling: 1, notStarted: 1, locked: 3 });
  });
});

describe('nextMilestone', () => {
  it('names the unfinished topic that blocks the next locked one', () => {
    expect(nextMilestone(tree)).toEqual({ unlock: 'Algebra Basics', topic: 'Percentages', left: 2, done: 4, total: 6 });
  });

  it('is null when nothing is locked', () => {
    const open: SkillTree = { ...tree, topics: [tree.topics[0]] };
    expect(nextMilestone(open)).toBeNull();
  });
});

describe('overall', () => {
  it('adds up the subjects and rounds the percentage', () => {
    expect(overall([{ done: 24, total: 48 }, { done: 18, total: 42 }])).toEqual({ done: 42, total: 90, percent: 47 });
  });
});
