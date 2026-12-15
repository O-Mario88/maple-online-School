/** How a note in the reader is stamped: its page and the time it was written. */

const NOON = 12;

/** "2:15 PM", in the reader's own time. */
function clock(at: Date): string {
  const h = at.getHours();
  const hour = h % NOON === 0 ? NOON : h % NOON;
  const minutes = String(at.getMinutes()).padStart(2, '0');
  return `${hour}:${minutes} ${h < NOON ? 'AM' : 'PM'}`;
}

/** "Page 4 • 2:15 PM": the page a note is on and when it was written. */
export function noteStamp(note: { page: number; created_at: string }): string {
  const at = new Date(note.created_at);
  const page = `Page ${note.page}`;
  return Number.isNaN(at.getTime()) ? page : `${page} • ${clock(at)}`;
}
