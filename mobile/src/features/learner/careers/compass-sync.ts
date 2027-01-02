/**
 * Keeps two devices from undoing each other's Career Compass. A change is sent with the copy this device started from
 * (`base`), so the server saves only what changed here; and what the server has is taken in only while nothing here is
 * unsaved, so an edit that did not get through stays on the page to be tried again.
 */
import type { components } from '@/lib/api/schema';

import { adoptSaves, type EventStatus, type Saves, savesNow } from './saved';

type Mine = components['schemas']['CompassMine'];

let held: { owner: string; mine: Mine } | null = null;

const savesOf = (m: Mine): Saves => ({
  careers: m.saved_careers,
  programs: m.saved_programs,
  institutions: m.saved_institutions,
  actions: m.actions,
  events: m.registrations as Record<string, EventStatus>,
  scholarships: m.saved_scholarships,
  scholarshipPlans: m.scholarship_plans,
  communities: m.communities,
});

/** One text for what is the same, whatever order its keys come in. */
const text = (v: unknown): string =>
  JSON.stringify(v, (_, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));

/** What the server has for `owner`, just read or just saved. */
export function compassServed(owner: string, mine: Mine): void {
  const unsaved = held?.owner === owner && text(savesNow()) !== text(savesOf(held.mine));
  if (unsaved) return;
  held = { owner, mine };
  adoptSaves(savesOf(mine));
}

/** The copy a change started from, to send with it; undefined when there is nothing to send. */
export function baseFor(owner: string, mine: Mine): { base?: Mine } | null {
  if (held?.owner !== owner) return {};
  return text(mine) === text(held.mine) ? null : { base: held.mine };
}

/** The server has `mine`, so the next change starts from it. */
export function compassKept(owner: string, mine: Mine): void {
  held = { owner, mine };
}
