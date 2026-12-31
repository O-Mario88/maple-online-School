import { closeUnsent, unsentClosed, unsentName } from './unsent-shared';

/**
 * What someone wrote that Maple does not have yet, kept in the browser so it outlives a lost connection or a closed
 * tab. It is found again only by the person who wrote it, and signing out removes it all. The phone apps:
 * lib/work/unsent.ts.
 */
const PREFIX = 'maple.unsent.';

export function readUnsent(person: number, work: string): unknown {
  try {
    return JSON.parse(window.localStorage.getItem(PREFIX + unsentName(person, work)) ?? 'null') as unknown;
  } catch {
    return null;
  }
}

/** Whether the browser kept it. It may be full or closed to this page: the words are still on the page. */
export function keepUnsent(person: number, work: string, value: unknown): boolean {
  if (unsentClosed()) return false;
  try {
    window.localStorage.setItem(PREFIX + unsentName(person, work), JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function dropUnsent(person: number, work: string): void {
  try {
    window.localStorage.removeItem(PREFIX + unsentName(person, work));
  } catch {
    // What is left is merged with what Maple holds when the work is next opened, so it can replace nothing.
  }
}

/** Whether anything this person wrote is still only here; anybody's, when who it was isn't known. */
export function anyUnsent(person?: number): boolean {
  try {
    const start = PREFIX + (person === undefined ? '' : `${person}.`);
    return Object.keys(window.localStorage).some((k) => k.startsWith(start));
  } catch {
    return false;
  }
}

export function clearUnsent(): void {
  closeUnsent();
  try {
    Object.keys(window.localStorage)
      .filter((k) => k.startsWith(PREFIX))
      .forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // Still named for the person who wrote it, so nobody else is shown it.
  }
}
