/**
 * Whether Pricing has been shown since the free month ended, for as long as the browser tab is open: a reload is still
 * the same visit. The phone apps have no reload, so there it lasts while the app is open.
 */
const KEY = 'maple.pricing.seen';

export function pricingSeenThisVisit(): boolean {
  try {
    return globalThis.sessionStorage?.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function keepPricingSeen(): void {
  try {
    globalThis.sessionStorage?.setItem(KEY, '1');
  } catch {
    // Storage is off: Pricing is shown again after a reload.
  }
}
