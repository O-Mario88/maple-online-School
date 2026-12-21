/**
 * The files of an exam application on this device and on the Go API: choosing one, sending it for a document, and
 * reading it back. Shared by the Documents step and My applications.
 */
import { useQueries } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { Platform } from 'react-native';

import type { Picture } from '@/components/picture';
import { API_URL, session } from '@/lib/api/client';
import { localUri } from '@/lib/files/local-file';
import { saveFile } from '@/lib/files/save-file';
import type { LocalFile } from '@/lib/network/feedback-media';

import { applicationKey } from './applicationData';
import { DOCUMENT_TYPES, type DocumentRow } from './documentsStep';

/** Each picture sent, by the document's number. */
export type DocumentThumbs = Record<number, Picture>;

const SEND_FAILED = 'Could not upload that file. Please try again.';
const isWeb = Platform.OS === 'web';

export async function pickFiles(many: boolean): Promise<LocalFile[]> {
  const picked = await DocumentPicker.getDocumentAsync({ type: DOCUMENT_TYPES, copyToCacheDirectory: true, multiple: many });
  if (picked.canceled) return [];
  return picked.assets.map((a) => ({ uri: a.uri, name: a.name, type: a.mimeType ?? '', ...(a.size == null ? {} : { size: a.size }), ...(a.file ? { file: a.file } : {}) }));
}

export async function sendFile(app: number, key: string, f: LocalFile): Promise<void> {
  const body = new FormData();
  body.append('doc_key', key);
  if (isWeb) body.append('file', f.file ?? (await (await fetch(f.uri)).blob()), f.name);
  // React Native sends a file from the device by its address.
  else body.append('file', { uri: f.uri, name: f.name, type: f.type } as unknown as Blob);
  const res = await session.fetch(new Request(`${API_URL}/api/v1/national-exams/applications/${app}/documents/`, { method: 'POST', body }));
  if (res.ok) return;
  const out = (await res.json().catch(() => ({}))) as { detail?: string };
  throw new Error(out.detail ?? SEND_FAILED);
}

async function readFile(app: number, doc: number): Promise<{ bytes: ArrayBuffer; type: string }> {
  const res = await session.fetch(new Request(`${API_URL}/api/v1/national-exams/applications/${app}/documents/${doc}/file/`));
  if (!res.ok) throw new Error('Could not open that file. Please try again.');
  return { bytes: await res.arrayBuffer(), type: res.headers.get('Content-Type') ?? 'application/octet-stream' };
}

/** The pictures among the learner's files, to draw beside their names; a file never changes under its number. */
export function useThumbs(app: number, rows: DocumentRow[]): DocumentThumbs {
  const files = rows.flatMap((r) => (r.file?.image ? [r.file] : []));
  return useQueries({
    queries: files.map((f) => ({
      queryKey: [...applicationKey(app), 'file', f.id],
      staleTime: Infinity,
      queryFn: async () => {
        const { bytes, type } = await readFile(app, f.id);
        return localUri(bytes, type, `exam-document-${f.id}.${type === 'image/png' ? 'png' : 'jpg'}`);
      },
    })),
    combine: (results) => Object.fromEntries(results.flatMap((r, i) => (r.data ? [[files[i].id, { uri: r.data }]] : []))),
  });
}

/** A PDF opens in its own tab on the web, and in the phone's share sheet. */
export async function openFile(app: number, row: DocumentRow): Promise<void> {
  if (!row.file) return;
  const { bytes, type } = await readFile(app, row.file.id);
  if (isWeb && window.open(await localUri(bytes, type, row.file.name), '_blank')) return;
  const problem = await saveFile(row.file.name, bytes, type);
  if (problem) throw new Error(problem);
}
