/**
 * The voice note and files a teacher adds to their private feedback before sending it (Q&A with
 * Learners): at most four in all, one of them a voice note. The API takes each by the id of the teacher's
 * own upload.
 */
import type { FeedbackFile } from './review';

/** As many as the API takes with one piece of feedback. */
export const MAX_FEEDBACK_FILES = 4;

export interface ApiAttachment {
  media: string;
  kind: 'voice' | 'file';
  name: string;
  duration_ms: number | null;
}

export const toAttachments = (files: readonly FeedbackFile[]): ApiAttachment[] =>
  files.map((f) => ({ media: f.media, kind: f.kind, name: f.name, duration_ms: f.durationMs }));

/** Feedback goes once it says something: words, a voice note or a file. */
export const canSend = (text: string, files: readonly FeedbackFile[]) => text.trim() !== '' || files.length > 0;

/** Adds a file; a new voice note replaces the old one, and the list never grows past the API's limit. */
export function withFile(files: readonly FeedbackFile[], file: FeedbackFile): FeedbackFile[] {
  const kept = file.kind === 'voice' ? files.filter((f) => f.kind !== 'voice') : [...files];
  return kept.length >= MAX_FEEDBACK_FILES ? kept : [...kept, file];
}

export const withoutFile = (files: readonly FeedbackFile[], media: string): FeedbackFile[] => files.filter((f) => f.media !== media);
