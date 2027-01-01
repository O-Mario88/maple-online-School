/**
 * Opening a file that belongs to someone's work. In the phone apps, and in a browser as narrow as a phone, it opens
 * in Maple (FileViewer.tsx), with the other files of the same work one press away. On a wider browser it opens in its
 * own tab, as before.
 */
import { Dimensions, Platform } from 'react-native';

import { openPath } from '@/features/learner/exams/apply/documentFiles';

/** From here up a browser has room for a tab of its own. */
const TAB_FROM = 768;

/** A file of someone's work, held by the Go API. */
export interface WorkOfFile {
  /** Where the Go API answers with it, to the person reading. */
  readonly path: string;
  readonly name: string;
  /** When it was added, where Maple knows it. */
  readonly addedAt?: string | null;
}

export interface OpenedFiles {
  readonly files: readonly WorkOfFile[];
  /** The one to begin with. */
  readonly at: number;
  /** Whose work and which, under the file's name: "Liam Okello · Audit with files". */
  readonly about: string;
  /** What a recording is, above its player: "Liam explains the work". */
  readonly voice: string;
}

let opened: OpenedFiles | null = null;
const listeners = new Set<() => void>();

function set(next: OpenedFiles | null): void {
  opened = next;
  listeners.forEach((l) => l());
}

export const openedFiles = (): OpenedFiles | null => opened;
export const closeFiles = (): void => set(null);

export function subscribeFiles(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The hosts on the screen, newest last. A phone shows a page over a pop-up only from inside that pop-up, so a pop-up
 * with files in it has a host of its own, and the newest draws.
 */
let hosts: readonly symbol[] = [];

export function hostFiles(host: symbol): () => void {
  hosts = [...hosts, host];
  listeners.forEach((l) => l());
  return () => {
    hosts = hosts.filter((h) => h !== host);
    listeners.forEach((l) => l());
  };
}

export const isFileHost = (host: symbol): boolean => hosts.at(-1) === host;

const opensInTab = (): boolean => Platform.OS === 'web' && Dimensions.get('window').width >= TAB_FROM;

/** Opens one file of a piece of work. `among` is every file beside it, in the order the page lists them. */
export async function openWorkFile(file: WorkOfFile, { among = [file], about = '', voice = 'Recording' }: { among?: readonly WorkOfFile[]; about?: string; voice?: string } = {}): Promise<void> {
  if (opensInTab()) return openPath(file.path, file.name);
  const at = among.findIndex((f) => f.path === file.path);
  set({ about, voice, ...(at < 0 ? { files: [file], at: 0 } : { files: among, at }) });
}
