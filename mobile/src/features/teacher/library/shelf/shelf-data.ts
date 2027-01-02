/** What the teacher's library shelf works out from its files: plain titles, their kind in words, and their order. */
import type { LibraryFileCard, LibraryFileKind } from '../library-data';

export type ShelfOrder = 'newest' | 'oldest' | 'name';

export const SHELF_ORDERS: readonly { key: ShelfOrder; label: string }[] = [
  { key: 'newest', label: 'Newest' },
  { key: 'oldest', label: 'Oldest' },
  { key: 'name', label: 'A to Z' },
];

/** What kind of file it is, in a word. */
export const KIND_WORDS: Record<LibraryFileKind, string> = { pdf: 'PDF', docx: 'Word', pptx: 'PowerPoint', xlsx: 'Excel', png: 'Picture', mp4: 'Video' };

const ENDING = /\.(pdf|docx|pptx|xlsx|png|jpe?g|mp4)$/i;

/** A file's name without its ending, on one line: the card says what kind of file it is in words. */
export function plainTitle(title: string): string {
  return title.replace(/\n/g, ' ').replace(ENDING, '');
}

/** "PDF · 2.4 MB", from the card's "PDF • 2.4 MB". */
export function kindLine(file: Pick<LibraryFileCard, 'kind' | 'meta'>): string {
  const size = file.meta.split(' • ').pop() ?? '';
  return size ? `${KIND_WORDS[file.kind]} · ${size}` : KIND_WORDS[file.kind];
}

/** The files in the chosen order. They come newest first. */
export function ordered<T extends { title: string }>(files: readonly T[], order: ShelfOrder): T[] {
  if (order === 'oldest') return [...files].reverse();
  if (order === 'name') return [...files].sort((a, b) => plainTitle(a.title).localeCompare(plainTitle(b.title), 'en', { numeric: true }));
  return [...files];
}

/** The files whose title holds the words searched for. */
export function searched<T extends { title: string }>(files: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  return q ? files.filter((f) => f.title.replace(/\n/g, ' ').toLowerCase().includes(q)) : [...files];
}

/** What an empty list says: why it is empty, and what to do about it. */
export function emptyWords(query: string, type: string, inTrash: boolean): { title: string; hint: string } {
  if (query.trim()) return { title: 'No files match your search', hint: 'Try other words, or another type of file.' };
  if (type !== 'all') return { title: 'No files of this type here', hint: 'Choose All Resources, or another place.' };
  if (inTrash) return { title: 'Nothing in the trash', hint: 'A file you move here can be restored.' };
  return { title: 'No files here yet', hint: 'Upload a file and it stays in this place.' };
}
