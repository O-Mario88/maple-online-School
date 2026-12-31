import { Directory, File, Paths } from 'expo-file-system';

import { closeUnsent, unsentClosed, unsentName } from './unsent-shared';

/**
 * What someone wrote that Maple does not have yet, kept in the app's own files so it outlives a lost connection, a
 * flat battery or a closed app. It is found again only by the person who wrote it, and signing out removes it all.
 * Web: lib/work/unsent.web.ts.
 */
const folder = () => new Directory(Paths.document, 'unsent-work');
const fileFor = (person: number, work: string) => new File(folder(), `${unsentName(person, work)}.json`);

export function readUnsent(person: number, work: string): unknown {
  try {
    const file = fileFor(person, work);
    return file.exists ? (JSON.parse(file.textSync()) as unknown) : null;
  } catch {
    return null;
  }
}

/** Whether the device kept it. It may be full: the words are still on the page, and are only not copied. */
export function keepUnsent(person: number, work: string, value: unknown): boolean {
  if (unsentClosed()) return false;
  try {
    const dir = folder();
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    const file = fileFor(person, work);
    if (!file.exists) file.create();
    file.write(JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function dropUnsent(person: number, work: string): void {
  try {
    const file = fileFor(person, work);
    if (file.exists) file.delete();
  } catch {
    // What is left is merged with what Maple holds when the work is next opened, so it can replace nothing.
  }
}

/** Whether anything this person wrote is still only here; anybody's, when who it was isn't known. */
export function anyUnsent(person?: number): boolean {
  try {
    const dir = folder();
    return dir.exists && dir.list().some((f) => person === undefined || f.name.startsWith(`${person}.`));
  } catch {
    return false;
  }
}

export function clearUnsent(): void {
  closeUnsent();
  try {
    const dir = folder();
    if (dir.exists) dir.delete();
  } catch {
    // Still named for the person who wrote it, so nobody else is shown it.
  }
}
