import { GRID_PARTS, GRID_TOTAL, gridProblems, gridTotal, mapleGrid, rubricNote, scoreLine, type ScoreGrid } from './score-grid';

describe('NCDC’s score grid', () => {
  it('scores relevance, accuracy and coherence out of 3 and excellence out of 1, ten in all', () => {
    expect(GRID_PARTS.map((p) => [p.key, p.max])).toEqual([
      ['relevance', 3],
      ['accuracy', 3],
      ['coherence', 3],
      ['excellence', 1],
    ]);
    expect(GRID_TOTAL).toBe(10);
    expect(gridTotal({ relevance: 3, accuracy: 2, coherence: 2, excellence: 1 })).toBe(8);
  });

  it('starts a teacher from Maple’s general wording, whole and within the API’s limits', () => {
    const g = mapleGrid();
    expect(gridProblems(g)).toEqual([]);
    expect(mapleGrid()).not.toBe(g);
  });

  it('names what a grid still lacks', () => {
    const g: ScoreGrid = { ...mapleGrid(), accuracy: { three: 'All right', two: ' ', one: 'Some right' }, excellence: '' };
    expect(gridProblems(g)).toEqual(['Say what scores 2 for accuracy.', 'Say what earns the excellence point.']);
    expect(gridProblems({ ...mapleGrid(), excellence: 'x'.repeat(501) })).toEqual(['Keep what earns the excellence point under 500 characters.']);
  });

  it('reads a score back as a learner sees it', () => {
    expect(scoreLine({ relevance: 3, accuracy: 2, coherence: 2, excellence: 0 })).toBe('7 of 10: relevance 3, accuracy 2, coherence 2, excellence 0');
  });

  it('tells a learner that neither the levels nor the grid score is a national grade', () => {
    expect(rubricNote(false)).toBe('These are Maple’s formative levels, to guide your learning. They are not a national grade.');
    expect(rubricNote(true)).toBe(
      'The levels are Maple’s formative levels, to guide your learning, and the score follows NCDC’s sample items. Neither is a national grade.',
    );
  });
});
