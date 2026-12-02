import type { components } from '@/lib/api/schema';

import { help as sampleHelp } from '@/mock/public';

import { helpFromApi, helpFromSample, searchHelp } from './help';

type SiteHelp = components['schemas']['SiteHelp'];

const page: SiteHelp = {
  topics: [
    {
      topic: 'Getting started',
      articles: [
        { title: 'Use Maple with very little data', answer: 'Turn on Low-data mode in Settings.', href: null },
        { title: 'Join your school’s class', answer: 'Ask your teacher for the class code.', href: '/qr-login' },
      ],
    },
    { topic: 'Safety', articles: [{ title: 'Privacy for parents', answer: 'We never sell personal data.', href: '/privacy' }] },
  ],
};

describe('the help centre from the API', () => {
  it('keeps the topics and answers in the order Maple wrote them', () => {
    const topics = helpFromApi(page, () => true);
    expect(topics.map((t) => t.topic)).toEqual(['Getting started', 'Safety']);
    expect(topics[0].articles[0]).toEqual({ title: 'Use Maple with very little data', answer: 'Turn on Low-data mode in Settings.' });
  });

  it('offers to open a page only when the build serves it', () => {
    const topics = helpFromApi(page, (href) => href !== '/qr-login');
    expect(topics[0].articles[1].href).toBeUndefined();
    expect(topics[1].articles[0].href).toBe('/privacy');
  });
});

describe('the sample help centre', () => {
  it("draws the design's topics with their links", () => {
    const topics = helpFromSample(sampleHelp);
    expect(topics.map((t) => t.topic)).toEqual(['Getting started', 'Paying', 'Safety']);
    expect(topics[0].articles.find((a) => a.href)?.href).toBe('/qr-login');
  });
});

describe('searching help', () => {
  const topics = helpFromApi(page, () => true);

  it('finds words in a title or an answer and drops topics with nothing left', () => {
    expect(searchHelp(topics, '  SELL ')).toEqual([{ topic: 'Safety', articles: [topics[1].articles[0]] }]);
    expect(searchHelp(topics, 'low-data').map((t) => t.articles.map((a) => a.title))).toEqual([['Use Maple with very little data']]);
  });

  it('shows everything for an empty search and nothing for no match', () => {
    expect(searchHelp(topics, ' ')).toEqual(topics);
    expect(searchHelp(topics, 'helicopter')).toEqual([]);
  });
});
