import { countWords, firstOpen, neededBy, outcomeTargets, revisionHref, type Topic, type TopicDetail, topicsShown } from './outcomes-data';

const topic = (id: number, assessed: number, band: Topic['band']): Topic => ({ id, name: `Topic ${id}`, strand: 'Algebra', level: 'Senior 3', subject: 'Mathematics', learners: 50, tried: assessed, assessed, average: assessed >= 5 ? 50 : null, band });
const at = '2027-02-12T09:00:00Z';
const detail: TopicDetail = {
  ...topic(1, 48, 'reteach'),
  outcomes: [
    { id: 10, name: 'Factorises', shown: 1, nearly: 0, practice: 1, learners: [{ id: 2, name: 'Brian', level: 'further_practice', work: 'A test', at }, { id: 1, name: 'Amina', level: 'demonstrating', work: 'A test', at }] },
    { id: 11, name: 'Uses the formula', shown: 0, nearly: 1, practice: 2, learners: [] },
    { id: 12, name: 'Chooses a method', shown: 0, nearly: 0, practice: 0, learners: [] },
  ],
  results: [
    { id: 1, name: 'Amina', percent: 90, so_far: false, band: 'ready' },
    { id: 2, name: 'Brian', percent: 30, so_far: false, band: 'reteach' },
    { id: 3, name: 'Cate', percent: null, so_far: false, band: 'unknown' },
  ],
};

test('topics nobody is assessed on are kept apart, never shown as low', () => {
  const list = [topic(1, 46, 'ready'), topic(2, 3, 'unknown'), topic(3, 0, 'unknown')];
  expect(topicsShown(list, '').waiting.map((t) => t.id)).toEqual([3]);
  expect(topicsShown(list, 'ready').marked.map((t) => t.id)).toEqual([1]);
  expect(firstOpen([...list, topic(4, 41, 'reteach')])?.id).toBe(4);
  expect(firstOpen([topic(3, 0, 'unknown')])).toBeUndefined();
});

test('an outcome says how many show it, and says when no work names it', () => {
  expect(countWords(detail.outcomes[0])).toBe('1 shown · 1 needs practice');
  expect(countWords(detail.outcomes[2])).toBe('No marked work names this outcome');
});

test('support begins with the outcome most learners need practice on, for those learners', () => {
  const all = outcomeTargets(detail);
  expect(all.map((t) => t.label)).toEqual(['Uses the formula', 'Factorises', 'Chooses a method', 'Topic 1, the whole topic']);
  expect(neededBy(detail, all[1], 'support').map((l) => l.name)).toEqual(['Brian']);
  expect(neededBy(detail, all[1], 'challenge').map((l) => l.name)).toEqual(['Amina']);
  expect(neededBy(detail, all[3], 'support').map((l) => l.name)).toEqual(['Brian']);
});

test('a revision lesson opens in the calendar with its title, and its class where only one is meant', () => {
  expect(revisionHref('Graphs & roots', [112])).toBe('/teach/calendar?modal=schedule&title=Revision%3A%20Graphs%20%26%20roots&class=112');
  expect(revisionHref('Graphs', [1, 2])).not.toContain('class=');
});
