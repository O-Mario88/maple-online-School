import { File } from 'expo-file-system';

import { chooseFiles } from '@/lib/files/choose-files';

/** A chosen file's bytes and name. On a phone `blob` is the device's own file, which knows its address (form-file.ts). */
export interface PickedFile {
  blob: Blob;
  name: string;
}

/** What a phone calls each kind of file; the web's chooser takes the endings themselves. */
const TYPES: Readonly<Record<string, readonly string[]>> = {
  '.pdf': ['application/pdf'],
  '.docx': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  '.pptx': ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  '.xlsx': ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  '.csv': ['text/csv', 'text/comma-separated-values', 'application/csv'],
  '.zip': ['application/zip'],
  '.png': ['image/png'],
  '.jpg': ['image/jpeg'],
  '.jpeg': ['image/jpeg'],
  '.webp': ['image/webp'],
  '.mp4': ['video/mp4'],
  '.mov': ['video/quicktime'],
  '.webm': ['video/webm'],
};
const ANY = '*/*';

/** The types a page's `accept` names, each once. An ending with no type here opens every file; the API checks it. */
export function typesOf(accept: string): string[] {
  const named = accept.split(',').flatMap((part) => {
    const kind = part.trim().toLowerCase();
    return kind.includes('/') ? [kind] : (TYPES[kind] ?? [ANY]);
  });
  return named.includes(ANY) ? [ANY] : [...new Set(named)];
}

/** Opens the phone's files for an upload (accept: e.g. ".pdf,.jpg,.jpeg,.png"); null if they cancel. Web: pick-file.web.ts. */
export async function pickUpload(accept: string): Promise<PickedFile | null> {
  const [asset] = await chooseFiles(typesOf(accept));
  return asset ? { blob: new File(asset.uri), name: asset.name } : null;
}
