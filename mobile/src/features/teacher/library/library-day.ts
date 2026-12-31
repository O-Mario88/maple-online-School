const KAMPALA_MS = 3 * 60 * 60 * 1000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The day a time falls on in Kampala, as "12 Oct 2026". */
export function libraryDay(iso: string): string {
  const d = new Date(new Date(iso).getTime() + KAMPALA_MS);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
