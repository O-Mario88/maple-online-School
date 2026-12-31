/**
 * Choosing and uploading what goes with a teacher's feedback: a PDF or picture from the device, and a
 * recorded voice note. Each goes up to /api/v1/media/ as the kind it is (the API checks it by its
 * contents), and the feedback then carries its id.
 */
import * as DocumentPicker from 'expo-document-picker';
import { Platform } from 'react-native';

import { API_URL, session } from '@/lib/api/client';

/** A file on the device (or in the browser) ready to upload. */
export interface LocalFile {
  uri: string;
  name: string;
  type: string;
  /** Its size in bytes, when the picker says. */
  size?: number;
  /** The browser's own file, when the picker gives one. */
  file?: Blob;
}

const DOCUMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

/** A PDF or picture the person picks, or null when they change their mind. */
export async function pickFeedbackFile(): Promise<LocalFile | null> {
  const picked = await DocumentPicker.getDocumentAsync({ type: DOCUMENT_TYPES, copyToCacheDirectory: true, multiple: false });
  const asset = picked.canceled ? undefined : picked.assets[0];
  if (!asset) return null;
  return { uri: asset.uri, name: asset.name, type: asset.mimeType ?? 'application/octet-stream', ...(asset.size ? { size: asset.size } : {}), ...(asset.file ? { file: asset.file } : {}) };
}

/** The uploaded file's id, or why it was refused. */
export async function uploadFeedbackMedia(kind: 'voice' | 'document', f: LocalFile): Promise<{ id: string } | { detail: string }> {
  const fallback = kind === 'voice' ? 'Could not upload the voice note. Please try again.' : 'Could not upload that file. Please try again.';
  try {
    const body = new FormData();
    if (Platform.OS === 'web') {
      body.append('file', f.file ?? (await (await fetch(f.uri)).blob()), f.name);
    } else {
      // React Native sends a file from the device by its address.
      body.append('file', { uri: f.uri, name: f.name, type: f.type } as unknown as Blob);
    }
    const res = await session.fetch(new Request(`${API_URL}/api/v1/media/?kind=${kind}`, { method: 'POST', body }));
    const out = (await res.json().catch(() => ({}))) as { id?: string; detail?: string };
    return res.ok && out.id ? { id: out.id } : { detail: out.detail ?? fallback };
  } catch {
    return { detail: fallback };
  }
}
