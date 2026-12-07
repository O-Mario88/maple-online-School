import { constructsBadge, constructsLine, type TopicConstructs } from './topic-constructs';

const plants: TopicConstructs = { items: [{ number: 2, name: 'Plant physiology and adaptation' }], awaiting: 0 };
const two: TopicConstructs = {
  items: [
    { number: 1, name: 'Cellular Organisation, Respiration, and Molecular Analysis' },
    { number: 4, name: 'Genetic, evolutionary, and ecological dynamics' },
  ],
  awaiting: 0,
};
const awaited: TopicConstructs = { items: [], awaiting: 4 };

describe('the end-of-cycle assessment constructs a topic counts towards', () => {
  it('names one construct with its number', () => {
    expect(constructsBadge(plants)).toBe('Construct 2');
    expect(constructsLine(plants)).toBe('Construct 2: Plant physiology and adaptation.');
  });

  it('names each construct of a topic in two', () => {
    expect(constructsBadge(two)).toBe('Constructs 1 and 4');
    expect(constructsLine(two)).toBe(
      'Construct 1: Cellular Organisation, Respiration, and Molecular Analysis. Construct 4: Genetic, evolutionary, and ecological dynamics.',
    );
  });

  it('says the subject’s constructs await its assessment guidelines', () => {
    expect(constructsBadge(awaited)).toBe('Constructs awaited');
    expect(constructsLine(awaited)).toBe('The subject’s 4 constructs await its assessment guidelines.');
    expect(constructsLine({ items: [], awaiting: 1 })).toBe('The subject’s 1 construct awaits its assessment guidelines.');
  });
});
