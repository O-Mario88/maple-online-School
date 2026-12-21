/** The days, times and numbers the school's exam forms take. */

/** A time of day in East Africa as the instant the API keeps. */
export const visitTime = (key: string, hhmm: string): string => new Date(`${key}T${hhmm}:00+03:00`).toISOString();

/** Whether a picked day is on the calendar ("2027-02-31" isn't). */
export function realDay(key: string): boolean {
  const d = new Date(`${key}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === key;
}

/** A whole number typed with or without its thousands apart, or null. */
export function wholeNumber(text: string): number | null {
  const plain = text.replace(/[,\s]/g, '');
  return /^\d{1,9}$/.test(plain) ? Number(plain) : null;
}
