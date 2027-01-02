import { NO_CONNECTION } from '@/lib/api/connection';

import type { SendFilm } from './send-film.types';

/** Sends a film from a browser. fetch does not say how much of a film has gone; this does. */
export const sendFilm: SendFilm = async (url, token, film, { onProgress, signal }) => {
  const form = new FormData();
  form.append('file', film.file ?? (await (await fetch(film.uri)).blob()), film.name);
  return new Promise((resolve, reject) => {
    const sending = new XMLHttpRequest();
    sending.open('POST', url);
    sending.setRequestHeader('Authorization', `Bearer ${token}`);
    sending.upload.onprogress = (e) => onProgress(e.lengthComputable && e.total > 0 ? e.loaded / e.total : 0);
    sending.onload = () => resolve({ status: sending.status, body: sending.responseText });
    sending.onerror = () => reject(new Error(NO_CONNECTION));
    sending.onabort = () => reject(new DOMException('Called off', 'AbortError'));
    signal.addEventListener('abort', () => sending.abort());
    sending.send(form);
  });
};
