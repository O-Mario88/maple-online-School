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

/**
 * An address the app's own web view can read the file from. It can't reach the app's cache, so the file goes in the
 * address. The phone does the writing out: a scan of six photos held the app still when it was done here.
 */
export async function pageAddress(bytes: ArrayBuffer, mimeType: string, name: string): Promise<string> {
  const file = new File(await localUri(bytes, mimeType, name));
  const text = await file.base64();
  file.delete();
  return `data:${mimeType};base64,${text}`;
}
