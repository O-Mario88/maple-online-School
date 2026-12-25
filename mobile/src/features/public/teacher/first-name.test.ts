import { firstName } from './TeacherOverview';

describe("a teacher's first name on their public page", () => {
  it.each([
    ['Sarah Namukasa', 'Sarah'],
    ['Ms. Sarah Kimani', 'Sarah'],
    // The activity page's sample teacher is written without a full stop, and practice teachers are "Tr.".
    ['Mr Daniel Kato', 'Daniel'],
    ['Tr. Naomi Tumusiime', 'Naomi'],
    ['Dr Achieng', 'Achieng'],
    // A first name that only begins like a title is a name.
    ['Mrisho Mpoto', 'Mrisho'],
    ['Drake Okello', 'Drake'],
  ])('%s → %s', (name, first) => {
    expect(firstName(name)).toBe(first);
  });
});
