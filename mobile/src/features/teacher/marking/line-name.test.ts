import { lineName } from './marking-page';

const line = { text: 'She gains 2,000.', highlighted: false, mark: null, comments: [] };

// A button's own name covers everything drawn inside it, so the highlight, the tick and the comments were silent.
test('a line says what the teacher has put on it, and what a press does now', () => {
  expect(lineName(line, 'highlight')).toBe('She gains 2,000. Press to highlight it');
  expect(lineName({ ...line, highlighted: true }, 'highlight')).toBe('She gains 2,000. Highlighted. Press to take the highlight off');
  expect(lineName({ ...line, mark: 'cross', comments: ['Say how.'] }, 'pen')).toBe('She gains 2,000. Marked as an error. 1 comment. Press to tick it, cross it or clear the mark');
  expect(lineName({ ...line, highlighted: true, mark: 'tick', comments: ['a', 'b'] }, 'comment')).toBe('She gains 2,000. Highlighted. Marked correct. 2 comments. Press to comment on it');
});
