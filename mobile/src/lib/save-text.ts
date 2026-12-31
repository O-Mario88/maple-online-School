import { Platform, Share } from 'react-native';

import { toast } from '@/lib/toast';

type WebDoc = { createElement: (t: 'a') => { href: string; download: string; click: () => void } };
type WebUrl = { createObjectURL: (b: unknown) => string; revokeObjectURL: (u: string) => void };
type BlobCtor = new (parts: string[], opts: { type: string }) => unknown;

/** Saves text as a file: a download on the web, the share sheet on phones. */
export function saveText(name: string, text: string, type = 'text/plain'): void {
  const g = globalThis as unknown as { document?: WebDoc; URL?: WebUrl; Blob?: BlobCtor };
  if (Platform.OS === 'web' && g.document && g.URL && g.Blob) {
    const url = g.URL.createObjectURL(new g.Blob([text], { type }));
    const a = g.document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    g.URL.revokeObjectURL(url);
    return;
  }
  Share.share({ message: text, title: name }).catch(() => undefined);
}

/** The app's own address on the web, or "" on a phone. */
export const webOrigin = (): string => (Platform.OS === 'web' ? ((globalThis as unknown as { location?: { origin?: string } }).location?.origin ?? '') : '');

/** Puts text on the clipboard where the browser has one; whether it did. */
export async function copyText(text: string): Promise<boolean> {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

const isCancelled = (e: unknown) => (e as { name?: string } | null)?.name === 'AbortError';

/** Opens the share sheet with a message. A browser that has none is given a copy of it, and the person is told. */
export async function shareText(message: string): Promise<void> {
  try {
    await Share.share({ message });
    return;
  } catch (e) {
    if (isCancelled(e)) return;
  }
  toast((await copyText(message)) ? 'Copied. Paste it where you want to send it.' : 'This browser can’t share or copy. Select the text and copy it yourself.');
}

/** Shares the page being viewed: the message plus its link on the web. */
export function sharePage(message: string): void {
  const href = (globalThis as unknown as { location?: { href?: string } }).location?.href;
  void shareText(href && Platform.OS === 'web' ? `${message} ${href}` : message);
}
