/**
 * The website's own pages that Maple's phone apps also open for someone who is signed in: the catalogue behind Search,
 * Help, a subject's page and so on. There the page sits between the app's top bar and bottom bar, and the website's bar,
 * with its menu button, "Sign in" and "Get started", stays away (components/shell/SignedInSite).
 */
import { createContext } from 'react';

/** Route names in app/_layout.tsx. The universities directory draws the same bars itself. */
export const SITE_PAGES: ReadonlySet<string> = new Set([
  'welcome',
  'courses/[slug]',
  'explore',
  'schools',
  'schools/pricing',
  'shorts',
  'live/[slug]',
  'past-papers/[board]/[subject]/[year]',
  '[handle]',
  'help',
  'pricing',
  'curriculums',
  'teachers',
  'teachers/apply',
  'about',
  'terms',
  'privacy',
]);

/** True inside those bars, where the website's own bar isn't drawn. */
export const InSignedInSite = createContext(false);
