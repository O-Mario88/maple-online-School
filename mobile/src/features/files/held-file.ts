/** A file of someone's work, read from the Go API and made ready to show. What it is comes from the server, never from its name. */
import { readFile } from '@/features/learner/exams/apply/documentFiles';
import { forgetFile } from '@/lib/files/forget-file';
import { localUri, pageAddress } from '@/lib/files/local-file';

export type HeldFile =
  | { readonly kind: 'picture' | 'sound'; readonly uri: string; readonly drop: () => void }
  | { readonly kind: 'pages'; readonly uri: string; readonly drop: () => void }
  | { readonly kind: 'words'; readonly words: string; readonly drop: () => void }
  | { readonly kind: 'other'; readonly drop: () => void };

const PDF = 'application/pdf';
const WORDS = 'text/plain';
/** The endings a phone's player and picture drawer go by. */
const ENDINGS: Readonly<Record<string, string>> = { 'image/jpeg': 'jpg', 'image/svg+xml': 'svg', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/mpeg': 'mp3' };
const nothing = () => undefined;

let opened = 0;

/** The copy on the device is the viewer's own: `drop` takes it away again once the file is closed. */
export async function holdFile(path: string): Promise<HeldFile> {
  const { bytes, type: header } = await readFile(path);
  const type = header.split(';')[0].trim().toLowerCase();
  if (type === WORDS) return { kind: 'words', words: new TextDecoder().decode(bytes), drop: nothing };
  const kind = type === PDF ? 'pages' : type.startsWith('image/') ? 'picture' : type.startsWith('audio/') ? 'sound' : 'other';
  if (kind === 'other') return { kind, drop: nothing };
  // A name of its own each time: the same address can hold a newer file, and a phone keeps pictures by name.
  opened += 1;
  const name = `opened-${opened}.${ENDINGS[type] ?? type.split('/')[1]}`;
  const uri = await (kind === 'pages' ? pageAddress(bytes, type, name) : localUri(bytes, type, name));
  return { kind, uri, drop: uri.startsWith('data:') ? nothing : () => forgetFile(uri) };
}
