/** A calendar date as people read it, "Mar 5, 2026", from its ISO day ("2026-03-05"), the same in every time zone. */
export function dayLabel(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}
