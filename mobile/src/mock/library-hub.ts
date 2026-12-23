/** Sample data for the learner's Digital Library and its reader. Fractions are written "2/3" (drawn stacked). */
import type { Engagement } from '@/lib/engagement';
import type { ShelfBook } from '@/lib/library/hub';

import { photos } from './photos';

const l = (n: string): number => photos.library[n];

export type { ShelfBook } from '@/lib/library/hub';

/** Who uploads library books, taken in turn. */
const UPLOADERS = ['Ms. Achieng', 'Mr. Okello', 'Ms. Nambasa', 'Mr. Tumusiime', 'Mrs. Harriet Akello'];

/** A small stable number from an id, so each book's sample figures never change. */
const seedOf = (id: string): number => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 100_003, 7);

/** Sample views, likes and comments for a book, steady per id. */
function usage(id: string): Omit<Engagement, 'rating'> {
  const n = seedOf(id);
  const views = 1_200 + (n % 18_000);
  return { uploader: UPLOADERS[n % UPLOADERS.length], views, likes: Math.round(views * (0.06 + (n % 7) / 100)), comments: 8 + (n % 140) };
}

const book = (id: string, title: string, subject: string, tag: string, cover: number, rating: number, over: Partial<ShelfBook> = {}): ShelfBook => ({
  id,
  title,
  subject,
  tag,
  level: 'Senior 3',
  type: 'E-books',
  language: 'English',
  publisher: 'Maple',
  rating,
  cover,
  approved: true,
  ...usage(id),
  ...over,
});

const books: ShelfBook[] = [
  // In the order the library lists them: the recommended (featured) books first, newest first, then the rest newest
  // first, so the topic chips come in the same order as on the real page.
  book('climate-change', 'Chemistry: Acids, Bases & Salts (S3)', 'Chemistry', 'Chemistry', l('t-climate-change'), 4.8, { level: 'Senior 3', topic: 'Acids, Bases and Salts', publisher: 'Maple' }),
  book('fractions', 'Mathematics: Quadratic Equations & Graphs (S3)', 'Mathematics', 'Mathematics', l('t-fractions'), 4.9, { level: 'Senior 3', topic: 'Quadratic Equations', publisher: 'Maple' }),
  book('solar-system', 'Physics: Linear Motion & Forces (S3)', 'Physics', 'Physics', l('t-solar-system'), 4.9, { level: 'Senior 3', topic: 'Linear & Non-Linear Motion', type: 'Videos', publisher: 'Maple' }),
  book('life-skills', 'Biology: Respiration & Gaseous Exchange (S3)', 'Biology', 'Biology', l('t-life-skills'), 4.8, { level: 'Senior 3', topic: 'Respiration', publisher: 'Maple' }),
  book('child-story', 'English: Formal Writing & Comprehension (S3)', 'English', 'English', l('t-child-story'), 4.7, { level: 'Senior 3', topic: 'Formal Letters & Reports', publisher: 'Fountain' }),
  book('maps-world', 'Geography: Map Reading & Fieldwork (S3)', 'Geography', 'Geography', l('t-maps-world'), 4.8, { level: 'Senior 3', topic: 'Map Work & Relief', publisher: 'Maple' }),
  book('p6-maths', 'Primary Mathematics Learner’s Book 6', 'Mathematics', 'Mathematics', l('rec-1'), 4.8, { level: 'Primary 6', topic: 'Fractions and Decimals', publisher: 'NCDC' }),
  book('p6-english', 'English for Primary 6 (Maple CBC)', 'English', 'English', l('t-p6-english'), 4.7, { level: 'Primary 6', topic: 'Comprehension & Composition', publisher: 'Fountain' }),
  book('p6-science', 'Integrated Science Learner’s Book 6', 'Integrated Science', 'Integrated Science', l('rec-3'), 4.6, { level: 'Primary 6', topic: 'Classification of Animals', publisher: 'NCDC' }),
  book('our-uganda', 'Social Studies: Our Uganda (P6)', 'Social Studies', 'Social Studies', l('t-our-uganda'), 4.6, { level: 'Primary 6', topic: 'East African Community', publisher: 'Fountain' }),
  book('money-me', 'History & Political Education: East Africa (S3)', 'History', 'History', l('t-money-me'), 4.8, { level: 'Senior 3', topic: 'East Africa Since 1800', publisher: 'Maple' }),
  book('science-home', 'Chemistry: Chemical Bonding & Structure (S3)', 'Chemistry', 'Chemistry', l('t-science-home'), 4.8, { level: 'Senior 3', topic: 'Chemical Bonding', publisher: 'Maple' }),
  book('p6-ict', 'ICT: Spreadsheets & Databases (S3)', 'ICT', 'ICT', l('rec-5'), 4.7, { level: 'Senior 3', topic: 'Electronic Spreadsheets', publisher: 'Maple' }),
  book('p6-cre', 'Christian Religious Education (S2)', 'Religious Education', 'R.E.', l('rec-6'), 4.7, { level: 'Senior 2', topic: 'Respect for Human Life', publisher: 'Maple' }),
  book('animal-world', 'Biology: Cells, Tissues & Classification (S1)', 'Biology', 'Biology', l('t-animal-world'), 4.8, { level: 'Senior 1', topic: 'Cells & Microscopes', publisher: 'Maple' }),
  book('coding-kids', 'ICT: Web Design & Digital Safety (S2)', 'ICT', 'ICT', l('t-coding-kids'), 4.8, { level: 'Senior 2', topic: 'Web Authoring', publisher: 'Maple' }),
  book('healthy-habits', 'Biology: Nutrition & Human Health (S2)', 'Biology', 'Biology', l('t-healthy-habits'), 4.7, { level: 'Senior 2', topic: 'Nutrition in Humans', type: 'Videos', publisher: 'Maple' }),
  book('christian-values', 'Religious Education: Ethics & Values (S3)', 'Religious Education', 'R.E.', l('t-christian-values'), 4.7, { level: 'Senior 3', topic: 'Justice & Peace', publisher: 'Maple' }),
  book('simple-machines', 'Physics: Work, Energy & Simple Machines (S2)', 'Physics', 'Physics', l('t-simple-machines'), 4.6, { level: 'Senior 2', topic: 'Work, Energy & Power', type: 'Videos', publisher: 'Maple' }),
  book('creative-writing', 'English: Essay Writing & Summary (S4)', 'English', 'English', l('t-creative-writing'), 4.7, { level: 'Senior 4', topic: 'Argumentative Writing', publisher: 'Oxford' }),
  book('digital-safety', 'ICT: Computer Hardware & Networks (S1)', 'ICT', 'ICT', l('t-digital-safety'), 4.6, { level: 'Senior 1', topic: 'Computer Hardware', type: 'Videos', publisher: 'Maple' }),
  book('uganda-stories', 'Social Studies: Peoples of Uganda (P5)', 'Social Studies', 'Social Studies', l('t-uganda-stories'), 4.7, { level: 'Primary 5', topic: 'Ethnic Groups of Uganda', language: 'Luganda', publisher: 'Fountain' }),
  book('model-essays', 'Model Essays & Marking Guide (S4)', 'English', 'English', l('t-model-essays'), 4.8, { level: 'Senior 4', topic: 'UCE Composition Skills', type: 'Teacher Guides', publisher: 'Maple' }),
  book('ple-top100', 'UNEB PLE Mathematics Practice Pack (P7)', 'Mathematics', 'Mathematics', l('t-ple-top100'), 4.8, { level: 'Primary 7', topic: 'PLE Revision & Problem Solving', type: 'Practice Papers', publisher: 'Maple' }),
  book('our-environment', 'Integrated Science: Matter & Energy (P7)', 'Integrated Science', 'Integrated Science', l('t-our-environment'), 4.7, { level: 'Primary 7', topic: 'Simple Machines & Energy', publisher: 'Maple' }),
  book('bible-stories', 'Religious Education: Faith & Community (P4)', 'Religious Education', 'R.E.', l('t-bible-stories'), 4.8, { level: 'Primary 4', topic: 'Living Together in Harmony', type: 'Audiobooks', publisher: 'Maple' }),
  book('uganda-pictures', 'Geography: Landforms of East Africa (S4)', 'Geography', 'Geography', l('t-uganda-pictures'), 4.6, { level: 'Senior 4', topic: 'East African Rift Valley', publisher: 'Fountain' }),
  book('project-ideas', 'CBC Competency Project Guide (S3)', 'Biology', 'Biology', l('t-project-ideas'), 4.8, { level: 'Senior 3', topic: 'Ecology & Conservation', publisher: 'Maple' }),
  book('p6-revision', 'UNEB UCE Mathematics Paper 1 & 2 Pack (S4)', 'Mathematics', 'Mathematics', l('teach-1'), 4.9, { level: 'Senior 4', topic: 'UCE Construct Revision', type: 'Practice Papers', publisher: 'Maple' }),
  book('water-cycle', 'Chemistry: Mole Concept & Stoichiometry (S5)', 'Chemistry', 'Chemistry', l('c-water-cycle'), 4.8, { level: 'Senior 5', topic: 'Physical Chemistry Foundations', publisher: 'Maple' }),
  book('reading-comp', 'Physics: Mechanics & Properties of Matter (S6)', 'Physics', 'Physics', l('c-reading-comp'), 4.7, { level: 'Senior 6', topic: 'Circular Motion & Gravitation', publisher: 'Maple' }),
  book('maths-olevel', 'Senior 1 Mathematics Learner’s Book', 'Mathematics', 'Mathematics', l('book'), 4.8, { level: 'Senior 1', topic: 'Number Bases & Integers', publisher: 'NCDC' }),
  // The book Daniel is reading today (the learner home's Continue Reading).
  book('our-changing-earth', 'Our Changing Earth', 'Geography', 'Geography', photos.learnerDashboard.earth, 4.7, { level: 'Senior 3', topic: 'Chapter 3', publisher: 'Maple' }),
];

/** 48 cards: eight written ones, then simplifying practice made from fraction pairs. */
const written = [
  { front: 'What is a fraction?', back: 'A fraction is a number that represents a part of a whole. It is written in the form a/b where a is the numerator and b is the denominator.', tag: 'Definition' },
  { front: 'What is the numerator?', back: 'The top number of a fraction. It tells how many equal parts we have.', tag: 'Definition' },
  { front: 'What is the denominator?', back: 'The bottom number of a fraction. It tells how many equal parts make the whole.', tag: 'Definition' },
  { front: 'What are equivalent fractions?', back: 'Fractions that name the same amount, such as 1/2 = 2/4 = 3/6.', tag: 'Definition' },
  { front: 'How do you compare fractions with the same denominator?', back: 'Compare the numerators. The larger numerator gives the larger fraction: 5/8 > 3/8.', tag: 'Method' },
  { front: 'Write 0.5 as a fraction.', back: '0.5 = 5/10 = 1/2', tag: 'Practice' },
  { front: 'Write 3/4 as a decimal.', back: '3/4 = 75/100 = 0.75', tag: 'Practice' },
  { front: 'Which is larger: 2/3 or 3/5?', back: '2/3 = 10/15 and 3/5 = 9/15, so 2/3 is larger.', tag: 'Practice' },
];
const PAIRS = [
  [1, 2],
  [2, 3],
  [3, 4],
  [2, 5],
  [3, 5],
  [5, 6],
  [3, 8],
  [5, 8],
];
const made = Array.from({ length: 40 }, (_, i) => {
  const [n, d] = PAIRS[i % PAIRS.length];
  const k = 2 + Math.floor(i / PAIRS.length);
  return { front: `Simplify ${n * k}/${d * k}.`, back: `${n * k}/${d * k} = ${n}/${d} (divide top and bottom by ${k})`, tag: 'Practice' };
});

export const libraryHub = {
  books,
  subjects: [
    { name: 'Mathematics', count: '1,342 resources', icon: l('subj-math') },
    { name: 'English', count: '2,156 resources', icon: l('subj-english') },
    { name: 'Biology', count: '1,120 resources', icon: l('subj-science') },
    { name: 'Physics', count: '980 resources', icon: l('subj-science') },
    { name: 'Chemistry', count: '940 resources', icon: l('subj-science') },
    { name: 'Integrated Science', count: '876 resources', icon: l('subj-science') },
    { name: 'Geography', count: '710 resources', icon: l('subj-social') },
    { name: 'History', count: '680 resources', icon: l('subj-social') },
    { name: 'ICT', count: '986 resources', icon: l('subj-ict') },
    { name: 'Religious Education', count: '512 resources', icon: l('subj-re') },
    { name: 'Social Studies', count: '640 resources', icon: l('subj-social') },
  ],
  levels: [
    'Primary 4',
    'Primary 5',
    'Primary 6',
    'Primary 7',
    'Senior 1',
    'Senior 2',
    'Senior 3',
    'Senior 4',
    'Senior 5',
    'Senior 6',
  ],
  ownLevels: ['Senior 3'],
  recommended: ['fractions', 'solar-system', 'climate-change', 'life-skills', 'maps-world', 'child-story'],
  /**
   * Reading progress, the three most recently opened, with the small square thumbnails the side column uses: the
   * book the learner home shows him reading today comes first.
   */
  continue: [
    { id: 'our-changing-earth', progress: 0.65, thumb: photos.learnerDashboard.earth, position: 65 },
    { id: 'fractions', progress: 0.68, thumb: l('c-fractions'), position: 82 },
    { id: 'child-story', progress: 0.4, thumb: l('c-child-story'), position: 40 },
  ],
  completed: [
    { id: 'water-cycle', on: 'Oct 20, 2026', thumb: l('c-water-cycle') },
    { id: 'reading-comp', on: 'Oct 15, 2026', thumb: l('c-reading-comp') },
    { id: 'maps-world', on: 'Oct 10, 2026', thumb: l('c-maps-world') },
  ],
  popular: ['coding-kids', 'child-story', 'healthy-habits', 'maps-world', 'christian-values', 'simple-machines'],
  newArrivals: ['climate-change', 'creative-writing', 'money-me', 'digital-safety', 'uganda-stories', 'science-home'],
  teacherPicks: ['model-essays', 'ple-top100', 'our-environment', 'bible-stories', 'uganda-pictures', 'project-ideas'],
  myLibrary: [
    { title: 'My Books', meta: '24 books saved', icon: l('my-1') },
    { title: 'Bookmarks', meta: '18 bookmarks', icon: l('my-2') },
    { title: 'Notes & Highlights', meta: '36 notes', icon: l('my-3') },
    { title: 'Recently Viewed', meta: '7 items', icon: l('my-4') },
  ],
  filters: {
    types: [
      ['E-books', 1245],
      ['Audiobooks', 238],
      ['Videos', 412],
      ['Articles', 936],
      ['Practice Papers', 286],
      ['Teacher Guides', 164],
      ['Flashcards', 320],
    ] as [string, number][],
    languages: ['English', 'Luganda', 'French', 'Swahili', 'Other'],
    publishers: ['Maple', 'NCDC', 'Oxford', 'Cambridge', 'Fountain', 'Other'],
  },
  reader: {
    publisherLine: 'Oxford University Press  •  2023',
    pages: 320,
    startPage: 12,
    contents: [
      { title: '2.1 Whole Numbers', page: 4 },
      { title: '2.2 Factors and Multiples', page: 8 },
      { title: '2.3 Fractions and Decimals', page: 11 },
      { title: '2.4 Percentages', page: 18 },
      { title: '2.5 Ratio and Proportion', page: 24 },
    ],
    /** Pages 11–13 are in this sample; the rest of the book shows a preview note. */
    content: {
      11: [
        { kind: 'h2', num: '2.3', title: 'Fractions and Decimals' },
        { kind: 'p', text: 'We use fractions every day: half a loaf of bread, a quarter of an hour, three-quarters of a tank of water.' },
        { kind: 'p', text: 'In this section you will learn to read, write, compare and convert fractions and decimals.' },
        { kind: 'takeaway', title: 'You will be able to', text: 'Compare fractions, find equivalent fractions and change fractions to decimals.' },
      ],
      12: [
        { kind: 'h2', num: '2.3', title: 'Fractions and Decimals' },
        { kind: 'p', text: 'A fraction is a number that represents a part of a whole. It can be written in the form a/b where a is the numerator and b is the denominator.' },
        { kind: 'mark', text: 'Fractions can be equivalent. For example,', rest: '1/2 = 2/4 = 3/6.' },
        { kind: 'h3', num: '2.3.1', title: 'Comparing Fractions' },
        { kind: 'p', text: 'To compare fractions with the same denominator, compare the numerators. The fraction with the larger numerator is the larger fraction.' },
        { kind: 'example', title: 'Example 1', lines: ['Compare 3/8 and 5/8.', 'Since 5 > 3, 5/8 is greater than 3/8.'] },
        { kind: 'takeaway', title: 'Key Takeaway', text: 'Fractions with the same denominator are compared by their numerators.' },
      ],
      13: [
        { kind: 'h3', num: '2.3.2', title: 'Fractions to Decimals' },
        { kind: 'p', text: 'To change a fraction to a decimal, make the denominator 10, 100 or 1000, or divide the numerator by the denominator.' },
        { kind: 'example', title: 'Example 2', lines: ['Write 3/4 as a decimal.', '3/4 = 75/100 = 0.75'] },
        { kind: 'takeaway', title: 'Key Takeaway', text: 'Tenths, hundredths and thousandths turn straight into decimals.' },
      ],
    } as Record<number, ({ kind: 'h2' | 'h3'; num: string; title: string } | { kind: 'p'; text: string } | { kind: 'mark'; text: string; rest: string } | { kind: 'example'; title: string; lines: string[] } | { kind: 'takeaway'; title: string; text: string })[]>,
    note: 'Important:\nSame denominator\n→ compare\nnumerators.',
    definitions: {
      numerator: 'The top number of a fraction: how many equal parts you have.',
      denominator: 'The bottom number of a fraction: how many equal parts make the whole.',
      equivalent: 'Having the same value, such as 1/2 and 2/4.',
    } as Record<string, string>,
    pie: l('pie'),
    shelf: [
      { name: 'Mathematics', count: '248 books', icon: l('r-math') },
      { name: 'English', count: '312 books', icon: l('r-english') },
      { name: 'Science', count: '286 books', icon: l('r-science') },
      { name: 'Social Studies', count: '198 books', icon: l('r-social') },
      { name: 'ICT', count: '124 books', icon: l('r-ict') },
      { name: 'Exam Revision', count: '420 resources', icon: l('r-exam') },
      { name: 'Teacher Lists', count: '56 curated lists', icon: l('r-lists') },
    ],
    types: ['All', 'Textbooks', 'Revision Guides', 'Past Papers', 'Teacher Lists', 'My Books', 'Flashcards'],
    menu: ['Library Home', 'My Books', 'Teacher Reading Lists', 'Flashcard Decks', 'Downloads', 'Notes & Highlights', 'Recently Viewed'],
    recommended: [
      { title: 'Mathematics for O-Level', meta: 'Oxford, 2023', rating: 4.8, cover: l('r-rec-1') },
      { title: 'A-Level Biology Revision', meta: 'CGP, 2024', rating: 4.7, cover: l('r-rec-2') },
      { title: 'English Language Skills', meta: 'Cambridge, 2023', rating: 4.6, cover: l('r-rec-3') },
      { title: 'Uganda History', meta: 'Fountain, 2022', rating: 4.5, cover: l('r-rec-4') },
    ],
    lists: [
      { title: 'O-Level Maths Essentials', who: 'Ms. Achieng', count: '12 books', icon: l('r-list-1') },
      { title: 'O-Level Science Core', who: 'Mr. Okello', count: '15 books', icon: l('r-list-2') },
      { title: 'Exam Revision Pack', who: 'Ms. Nambasa', count: '18 books', icon: l('r-list-3') },
      { title: 'Top 100 Past Questions', who: 'Maple Teachers', count: '100 resources', icon: l('r-list-4') },
    ],
    autoIcon: l('r-auto'),
    deckIcon: l('r-deck'),
    decks: {
      'My Decks': { name: 'Fractions and Decimals', cards: [...written, ...made] },
      'Class Decks': { name: 'Equivalent Fractions (Ms. Achieng)', cards: [written[3], written[4], ...made.slice(0, 22)] },
      Saved: { name: 'Saved cards', cards: [written[0], written[3]] },
    },
    /** Cards already rated in "My Decks": 12 Good and 3 Hard, so the deck shows 28%. */
    startRatings: { ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [8 + i, 'good'])), 20: 'hard', 21: 'hard', 22: 'hard' } as Record<number, 'again' | 'hard' | 'good' | 'easy'>,
  },
};
