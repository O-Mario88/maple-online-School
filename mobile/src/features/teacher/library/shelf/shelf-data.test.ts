import { emptyWords, kindLine, ordered, plainTitle, searched } from './shelf-data';

const files = [{ title: 'Worksheet\n10.docx' }, { title: 'Algebra.pdf' }, { title: 'Worksheet 2.docx' }];

it('names a file without its ending, and says its kind in words', () => {
  expect(plainTitle('O-Level Maths\nPast Paper 2023.pdf')).toBe('O-Level Maths Past Paper 2023');
  expect(plainTitle('Notes v1.2')).toBe('Notes v1.2');
  expect(kindLine({ kind: 'pptx', meta: 'PPTX • 8.1 MB' })).toBe('PowerPoint · 8.1 MB');
});

it('orders files newest first as they come, oldest first, or by name with numbers in order', () => {
  const names = (list: { title: string }[]) => list.map((f) => plainTitle(f.title));
  expect(names(ordered(files, 'newest'))).toEqual(['Worksheet 10', 'Algebra', 'Worksheet 2']);
  expect(names(ordered(files, 'oldest'))).toEqual(['Worksheet 2', 'Algebra', 'Worksheet 10']);
  expect(names(ordered(files, 'name'))).toEqual(['Algebra', 'Worksheet 2', 'Worksheet 10']);
});

it('finds words across a name broken over two lines', () => {
  expect(searched(files, ' worksheet 10 ')).toEqual([files[0]]);
  expect(searched(files, '')).toHaveLength(3);
});

it('says why a list is empty', () => {
  expect(emptyWords('x', 'all', false).title).toBe('No files match your search');
  expect(emptyWords('', 'videos', false).title).toBe('No files of this type here');
  expect(emptyWords('', 'all', true).title).toBe('Nothing in the trash');
  expect(emptyWords('', 'all', false).title).toBe('No files here yet');
});
