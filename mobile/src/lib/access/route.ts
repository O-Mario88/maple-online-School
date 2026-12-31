/**
 * Where the free month sends people. Once it has ended, they land on the Pricing page the
 * first time they open the app in a visit, and any page a plan opens takes them there too;
 * a page above their plan does as well, asking for the plan that opens it.
 * Visitors browsing free go to sign-up.
 */
import type { Phase, Tier } from './trial';

export const PRICING = '/plans';
/** Pages that open straight away: where a plan is paid for, and where a safety concern is reported. */
const NEVER_FIRST_TO_PRICING: readonly string[] = ['/learn/billing', '/admin/subscription', '/report-concern'];

interface Where {
  path: string;
  /** The whole address asked for, with what follows the ?, for Pricing to lead back to. */
  page?: string;
  /** The person's phase, or null with no plan to check (browsing free, or no plans yet). */
  phase: Phase | null;
  lock: { reason: 'pay' | 'upgrade' | 'signup'; needs?: Tier } | null;
  /** Whether Pricing has been shown this visit since the free month ended. */
  pricingSeen: boolean;
}

export function accessRedirect({ path, page, phase, lock, pricingSeen }: Where): string | null {
  if (lock?.reason === 'signup') return '/sign-up';
  if (lock?.reason === 'pay') return PRICING;
  if (lock?.reason === 'upgrade') return lock.needs ? `${PRICING}?need=${lock.needs}` : PRICING;
  if (phase === 'locked' && !pricingSeen && path !== PRICING && !NEVER_FIRST_TO_PRICING.includes(path)) return page ? `${PRICING}?next=${encodeURIComponent(page)}` : PRICING;
  return null;
}

/** The page of Maple that Pricing leads back to, or null when the address names none. */
export function pageAfterPricing(next: string | string[] | undefined): string | null {
  if (typeof next !== 'string' || !/^\/(?![/\\])/.test(next)) return null;
  return next.split(/[?#]/)[0] === PRICING ? null : next;
}

/** The address of the page open now: its path with what follows the ?, less what the path already names. */
export function pageAddress(path: string, params: Readonly<Record<string, string | string[] | undefined>>): string {
  const inPath = new Set(path.split('/').map(decodeURIComponent));
  const rest = Object.entries(params).filter((p): p is [string, string] => typeof p[1] === 'string' && !inPath.has(p[1]));
  const query = new URLSearchParams(rest).toString();
  return query ? `${path}?${query}` : path;
}
