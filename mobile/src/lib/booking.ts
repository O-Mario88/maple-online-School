/** Teacher storefront rules: the @handle in the address, and the teacher's own link. */

/** The ?ref= value a teacher's own link carries; bookings through it are commission-free (bring your own students). */
export const DIRECT_REF = 'direct';

const HANDLE = /^@([a-z0-9][a-z0-9-]{1,38})$/i;

/** "@sarah-kimani" → "sarah-kimani"; anything that isn't an @handle → null. */
export function parseHandle(segment: string | undefined): string | null {
  const match = segment ? HANDLE.exec(segment) : null;
  return match ? match[1].toLowerCase() : null;
}
