/** A save Maple refused because the work was changed on another device since this one read it. */
export class ChangedElsewhereError extends Error {}

/** A refused save as the page hears it, in the server's words. */
export function saveRefused(error: unknown, fallback: string): Error {
  const { code, detail = fallback } = (error ?? {}) as { code?: string; detail?: string };
  return code === 'stale_revision' ? new ChangedElsewhereError(detail) : new Error(detail);
}
