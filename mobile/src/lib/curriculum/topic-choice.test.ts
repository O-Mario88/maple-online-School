import { choiceLine, SCHOOL_CHOICE_LABEL, type TopicChoice } from './topic-choice';

const games: TopicChoice = { kind: 'topic', name: 'Term 1 games', pick: 2, options: ['Basketball', 'Rugby', 'Hockey'] };

describe('a topic the syllabus leaves to the school', () => {
  it('is labelled as the school’s choice', () => {
    expect(SCHOOL_CHOICE_LABEL).toBe('School’s choice');
  });

  it('names its group and the topics a school picks from', () => {
    expect(choiceLine(games)).toBe('Term 1 games: each school chooses two of these three, Basketball, Rugby and Hockey.');
  });

  it('names the subtopics a school picks one of', () => {
    expect(choiceLine({ kind: 'subtopic', name: '', pick: 1, options: ['Poultry', 'Rabbits'] })).toBe(
      'Each school chooses one of these subtopics, Poultry and Rabbits.',
    );
  });

  it('writes large counts as numbers', () => {
    const many = Array.from({ length: 12 }, (_, i) => `Game ${i + 1}`);
    expect(choiceLine({ ...games, pick: 11, options: many })).toMatch(/^Term 1 games: each school chooses 11 of these 12, Game 1, /);
  });
});
