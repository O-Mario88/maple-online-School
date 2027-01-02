import { File, UploadType } from 'expo-file-system';

import { NO_CONNECTION } from '@/lib/api/connection';
import type { LocalFile } from '@/lib/network/feedback-media';

import type { FilmAnswer, SendFilm } from './send-film.types';

/** Sends a film from the phone without reading it all into memory first. In a browser: send-film.web.ts. */
export const sendFilm: SendFilm = async (url, token, film: LocalFile, { onProgress, signal }): Promise<FilmAnswer> => {
  try {
    const { status, body } = await new File(film.uri).upload(url, {
      uploadType: UploadType.MULTIPART,
      fieldName: 'file',
      mimeType: film.type || 'video/mp4',
      headers: { Authorization: `Bearer ${token}` },
      onProgress: ({ bytesSent, totalBytes }) => onProgress(totalBytes > 0 ? bytesSent / totalBytes : 0),
      signal,
    });
    return { status, body };
  } catch (cause) {
    if (signal.aborted) throw cause;
    throw new Error(NO_CONNECTION, { cause });
  }
};
