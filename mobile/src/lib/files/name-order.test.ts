import { byName } from './name-order';

const named = (...names: string[]) => names.map((name) => ({ name }));

describe('byName', () => {
  test('puts pages chosen together in the order of their numbers, however the phone hands them back', () => {
    // An iPhone gave six pages chosen in order back as 5, 1, 2, 4, 3, 6.
    expect(byName(named('page-5.jpg', 'page-1.jpg', 'page-10.jpg', 'page-4.jpg', 'Page-3.jpg', 'page-2.jpg')).map((f) => f.name)).toEqual(['page-1.jpg', 'page-2.jpg', 'Page-3.jpg', 'page-4.jpg', 'page-5.jpg', 'page-10.jpg']);
  });

  test('keeps the order given for files with the same name, and leaves the list it was given alone', () => {
    const given = [{ name: 'image.jpg', id: 1 }, { name: 'image.jpg', id: 2 }, { name: 'a.jpg', id: 3 }];
    expect(byName(given).map((f) => f.id)).toEqual([3, 1, 2]);
    expect(given.map((f) => f.id)).toEqual([1, 2, 3]);
  });

  test('orders camera names by their number', () => {
    expect(byName(named('IMG_0999.JPG', 'IMG_1000.JPG', 'IMG_0098.JPG')).map((f) => f.name)).toEqual(['IMG_0098.JPG', 'IMG_0999.JPG', 'IMG_1000.JPG']);
  });
});
