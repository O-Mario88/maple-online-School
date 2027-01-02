/**
 * What a voice is recorded as. It is heard on other devices, so a browser records what the phones do, AAC in MP4,
 * wherever it can: an iPhone cannot play WebM. AAC is asked for by name, as a browser asked only for MP4 may put
 * another sound inside it that an iPhone cannot play either.
 */
export interface VoiceFormat {
  /** What a browser's recorder is asked for; the phone apps have their own. */
  mimeType?: string;
  type: string;
  ending: string;
}

const AAC = 'audio/mp4;codecs=mp4a.40.2';
const PHONE: VoiceFormat = { type: 'audio/mp4', ending: 'm4a' };
const WEBM: VoiceFormat = { mimeType: 'audio/webm', type: 'audio/webm', ending: 'webm' };

const browserCan = (type: string) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type);

export function voiceFormat(os: string, can: (type: string) => boolean = browserCan): VoiceFormat {
  if (os !== 'web') return PHONE;
  return can(AAC) ? { ...PHONE, mimeType: AAC } : WEBM;
}
