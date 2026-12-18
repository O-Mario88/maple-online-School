/**
 * The voice notes and files a teacher is adding to each answer's feedback before sending it: one recording
 * at a time across the page, each upload sent to the API as soon as it's made (real builds), and kept on
 * the page in the sample build.
 */
import { useState } from 'react';
import { Platform } from 'react-native';

import { MAX_FEEDBACK_FILES, withFile, withoutFile } from '@/lib/network/feedback-files';
import { type LocalFile, pickFeedbackFile } from '@/lib/network/feedback-media';
import type { FeedbackFile } from '@/lib/network/review';
import { toast } from '@/lib/toast';

import { useVoiceNote } from './use-voice-note';

/** Real builds upload each file and answer its id, or null when the API refused (it says why). */
export type UploadFeedbackFile = (kind: 'voice' | 'document', file: LocalFile) => Promise<string | null>;

// A browser records WebM; the phones record AAC in MP4.
const VOICE = Platform.OS === 'web' ? { name: 'voice-note.webm', type: 'audio/webm' } : { name: 'voice-note.m4a', type: 'audio/mp4' };
const NONE: readonly FeedbackFile[] = [];

export function useFeedbackFiles(upload: UploadFeedbackFile | undefined) {
  const voice = useVoiceNote();
  const [pending, setPending] = useState<Readonly<Record<string, readonly FeedbackFile[]>>>({});
  const [recordingFor, setRecordingFor] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const add = (id: string, file: FeedbackFile) => setPending((p) => ({ ...p, [id]: withFile(p[id] ?? NONE, file) }));
  // The sample build has no API: the file stays on the page under a made-up id.
  const store = async (id: string, kind: 'voice' | 'document', file: LocalFile) => {
    setBusy(id);
    try {
      return upload ? await upload(kind, file) : `sample-${Date.now()}`;
    } finally {
      setBusy(null);
    }
  };

  const finishRecording = async (id: string) => {
    const rec = await voice.stop();
    setRecordingFor(null);
    if (!rec) return;
    const media = await store(id, 'voice', { uri: rec.uri, ...VOICE });
    if (media) add(id, { kind: 'voice', media, name: '', url: rec.uri, contentType: VOICE.type, durationMs: rec.durationMs });
  };

  return {
    files: (id: string) => pending[id] ?? NONE,
    recordingFor,
    elapsedMs: voice.elapsedMs,
    busy,
    toggleVoice: async (id: string) => {
      if (recordingFor === id) return finishRecording(id);
      if (recordingFor) {
        toast('Finish the voice note you are recording first.');
        return;
      }
      if (await voice.start()) setRecordingFor(id);
    },
    attach: async (id: string) => {
      if ((pending[id] ?? NONE).length >= MAX_FEEDBACK_FILES) {
        toast('Feedback can carry up to four voice notes and files.');
        return;
      }
      const file = await pickFeedbackFile();
      if (!file) return;
      const media = await store(id, 'document', file);
      if (media) add(id, { kind: 'file', media, name: file.name, url: file.uri, contentType: file.type, durationMs: null });
    },
    remove: (id: string, media: string) => setPending((p) => ({ ...p, [id]: withoutFile(p[id] ?? NONE, media) })),
    /** Editing sent feedback starts from what went with it. */
    begin: (id: string, files: readonly FeedbackFile[]) => setPending((p) => ({ ...p, [id]: files })),
    clear: (id: string) => setPending((p) => ({ ...p, [id]: NONE })),
  };
}
