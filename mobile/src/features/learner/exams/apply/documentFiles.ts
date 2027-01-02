/**
 * The files of an exam application on this device and on the Go API: choosing one, sending it for a document, and
 * reading it back. Shared by the Documents step and My applications.
 */
import { useQueries } from '@tanstack/react-query';
import { Platform } from 'react-native';

import type { Picture } from '@/components/picture';
import { API_URL, session } from '@/lib/api/client';
import { chooseFiles } from '@/lib/files/choose-files';
import { localUri } from '@/lib/files/local-file';
import { byName } from '@/lib/files/name-order';
import { saveFile } from '@/lib/files/save-file';
import type { LocalFile } from '@/lib/network/feedback-media';

import { applicationKey } from './applicationData';
import { DOCUMENT_TYPES, type DocumentRow } from './documentsStep';

/** Each picture sent, by the document's number. */
export type DocumentThumbs = Record<number, Picture>;

const SEND_FAILED = 'Could not upload that file. Please try again.';
const isWeb = Platform.OS === 'web';

/** The files the person chooses, several of them in the order of their names. */
export async function pickFiles(many: boolean, types: readonly string[] = DOCUMENT_TYPES): Promise<LocalFile[]> {
  return byName(await chooseFiles(types, many)).map((a) => ({ uri: a.uri, name: a.name, type: a.mimeType ?? '', ...(a.size == null ? {} : { size: a.size }), ...(a.file ? { file: a.file } : {}) }));
}

const APPLICATIONS = '/api/v1/national-exams/applications';

/** Sends files as one form to an address of the Go API, with the fields that say what they are, and gives back its answer. */
export async function postFiles(path: string, fields: Readonly<Record<string, string>>, files: readonly LocalFile[]): Promise<unknown> {
  const body = new FormData();
  Object.entries(fields).forEach(([name, value]) => body.append(name, value));
  for (const f of files) {
    if (isWeb) body.append('file', f.file ?? (await (await fetch(f.uri)).blob()), f.name);
    // React Native sends a file from the device by its address.
    else body.append('file', { uri: f.uri, name: f.name, type: f.type } as unknown as Blob);
  }
  const res = await session.fetch(new Request(`${API_URL}${path}`, { method: 'POST', body }));
  const out = (await res.json().catch(() => ({}))) as { detail?: string };
  if (res.ok) return out;
  throw new Error(out.detail ?? SEND_FAILED);
}

export const postFile = (path: string, fields: Readonly<Record<string, string>>, f: LocalFile): Promise<unknown> => postFiles(path, fields, [f]);

export async function sendFile(app: number, key: string, f: LocalFile): Promise<void> {
  await postFile(`${APPLICATIONS}/${app}/documents/`, { doc_key: key }, f);
}

export async function readFile(path: string): Promise<{ bytes: ArrayBuffer; type: string }> {
  const res = await session.fetch(new Request(`${API_URL}${path}`));
  if (!res.ok) throw new Error('Could not open that file. Please try again.');
  return { bytes: await res.arrayBuffer(), type: res.headers.get('Content-Type') ?? 'application/octet-stream' };
}

const documentPath = (app: number, doc: number) => `${APPLICATIONS}/${app}/documents/${doc}/file/`;

/** The pictures among the learner's files, to draw beside their names; a file never changes under its number. */
export function useThumbs(app: number, rows: DocumentRow[]): DocumentThumbs {
  const files = rows.flatMap((r) => (r.file?.image ? [r.file] : []));
  return useQueries({
    queries: files.map((f) => ({
      queryKey: [...applicationKey(app), 'file', f.id],
      staleTime: Infinity,
      queryFn: async () => {
        const { bytes, type } = await readFile(documentPath(app, f.id));
        return localUri(bytes, type, `exam-document-${f.id}.${type === 'image/png' ? 'png' : 'jpg'}`);
      },
    })),
    combine: (results) => Object.fromEntries(results.flatMap((r, i) => (r.data ? [[files[i].id, { uri: r.data }]] : []))),
  });
}

/** An address this device can draw a file of the Go API from. The name is the caller's own, never the file's. */
export async function drawablePath(path: string, name: string): Promise<string> {
  const { bytes, type } = await readFile(path);
  return localUri(bytes, type, name);
}

/** Keeps a file of the Go API on the device. */
export async function downloadPath(path: string, name: string): Promise<void> {
  const { bytes, type } = await readFile(path);
  const problem = await saveFile(name, bytes, type);
  if (problem) throw new Error(problem);
}

/** A file opens in its own tab on the web, and in the phone's share sheet. */
export async function openPath(path: string, name: string): Promise<void> {
  const { bytes, type } = await readFile(path);
  if (isWeb && window.open(await localUri(bytes, type, name), '_blank')) return;
  const problem = await saveFile(name, bytes, type);
  if (problem) throw new Error(problem);
}

export async function openFile(app: number, row: DocumentRow): Promise<void> {
  if (row.file) await openPath(documentPath(app, row.file.id), row.file.name);
}
