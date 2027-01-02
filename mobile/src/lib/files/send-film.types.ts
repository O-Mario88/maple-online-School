import type { LocalFile } from '@/lib/network/feedback-media';

export interface FilmAnswer {
  status: number;
  body: string;
}

/** Sends one film to an address, saying how much of it has gone (0 to 1). It throws when it was called off or Maple was not reached. */
export type SendFilm = (url: string, token: string, film: LocalFile, watch: { onProgress: (share: number) => void; signal: AbortSignal }) => Promise<FilmAnswer>;
