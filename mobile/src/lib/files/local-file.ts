import { File, Paths } from 'expo-file-system';

/**
 * Phones: keeps the file in the app's cache and answers its address there, so it can be drawn. The name must be the
 * caller's own, not one from the file. Web: lib/files/local-file.web.ts.
 */
export async function localUri(bytes: ArrayBuffer, _mimeType: string, name: string): Promise<string> {
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  file.write(new Uint8Array(bytes));
  return file.uri;
}
