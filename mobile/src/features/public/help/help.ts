/**
 * The help centre (/help) as the page draws it, from the design's sample or from the API
 * (GET /api/v1/site/help/): topics of short answers, some opening a Maple page.
 */
import type { components } from '@/lib/api/schema';
import type { MockData } from '@/mock';

type SiteHelp = components['schemas']['SiteHelp'];
type SampleHelp = MockData['publicPages']['help'];
type SampleStatus = MockData['publicPages']['status'];

export interface HelpArticle {
  title: string;
  answer: string;
  /** The Maple page the answer opens. */
  href?: string;
}

export interface HelpTopic {
  topic: string;
  articles: readonly HelpArticle[];
}

/** The API's help centre; a link shows only when this build serves its page. */
export function helpFromApi(page: SiteHelp, served: (href: string) => boolean): HelpTopic[] {
  return page.topics.map((t) => ({
    topic: t.topic,
    articles: t.articles.map(({ title, answer, href }) => (href && served(href) ? { title, answer, href } : { title, answer })),
  }));
}

/** The design's sample help centre, links and all. */
export function helpFromSample(sample: SampleHelp): HelpTopic[] {
  return sample.map((t) => ({
    topic: t.topic,
    articles: t.articles.map((a) => ({ title: a.title, answer: a.answer, ...('href' in a && a.href ? { href: a.href } : {}) })),
  }));
}

/** The answers whose title or text holds the search; topics left with none are dropped. */
export function searchHelp(topics: readonly HelpTopic[], query: string): HelpTopic[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...topics];
  return topics
    .map((t) => ({ ...t, articles: t.articles.filter((a) => `${a.title} ${a.answer}`.toLowerCase().includes(q)) }))
    .filter((t) => t.articles.length > 0);
}

/** One row of the service status panel. */
export interface ServiceRow {
  service: string;
  state: string;
  working: boolean;
}

/** How support answers a request to chat on WhatsApp. */
export interface WhatsAppSupport {
  reply: string;
  hours: string;
}

/** The status panel Maple posted, in order. */
export function statusFromApi(page: SiteHelp): ServiceRow[] {
  return page.status.map(({ service, state, working }) => ({ service, state, working }));
}

/** The design's sample status panel; a service is working when the sample says "Working". */
export function statusFromSample(sample: SampleStatus): ServiceRow[] {
  return sample.map((s) => ({ service: s.service, state: s.state, working: s.state === 'Working' }));
}

/** What the page says once support has the request. */
export function whatsappNote(w: WhatsAppSupport): string {
  return `Support will message you on WhatsApp ${w.reply} (${w.hours}).`;
}
