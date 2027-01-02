/** Which of the files on the screen still need a front, and the order they are drawn in: one at a time. */
import type { PickedFile } from '@/lib/pick-file';

import type { LibraryFileCard } from '../library-data';

export interface FrontMakerProps {
  /** The files on the screen: a library of hundreds is never drawn at once. */
  files: readonly LibraryFileCard[];
  save: (file: LibraryFileCard, front: PickedFile) => Promise<void>;
}

/** A file as it is now: a corrected one is drawn again. */
export const frontKey = (f: LibraryFileCard): string => `${f.id}-${f.version ?? 1}`;

/** The next file to draw: one with no front that hasn't been tried since the page opened, and no larger than `most` bytes. */
export function nextFront(files: readonly LibraryFileCard[], tried: readonly string[], most = Infinity): LibraryFileCard | undefined {
  return files.find((f) => f.drawFrom !== undefined && f.drawFrom.bytes <= most && !tried.includes(frontKey(f)));
}

/** The bytes in a picture's data address. */
export function bytesOf(address: string): Uint8Array<ArrayBuffer> {
  const raw = atob(address.slice(address.indexOf(',') + 1));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
