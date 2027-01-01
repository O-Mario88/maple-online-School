/**
 * Recording a voice note for feedback with the device's microphone (expo-audio): asks for the microphone
 * the first time, and gives back the recording and how long it is. It records only while its page is in front:
 * leaving the page or the app pauses it, keeping what was said, and the person carries on or stops it on return.
 */
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { useState } from 'react';
import { Platform } from 'react-native';

import { usePlaySession } from '@/lib/media/playback';
import { voiceFormat } from '@/lib/media/voice-format';
import { toast } from '@/lib/toast';

export interface Recording {
  uri: string;
  durationMs: number;
  /** The kind of sound, and the ending its file name carries. */
  type: string;
  ending: string;
}

const TICK_MS = 250;

export function useVoiceNote() {
  const { mimeType, type, ending } = voiceFormat(Platform.OS);
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, web: { ...RecordingPresets.HIGH_QUALITY?.web, mimeType } });
  const state = useAudioRecorderState(recorder, TICK_MS);
  const [paused, setPaused] = useState(false);
  // Held like a player: one sound at a time, and only on the page in front.
  const session = usePlaySession(() => {
    recorder.pause();
    setPaused(true);
  });

  const start = async (): Promise<boolean> => {
    try {
      const { granted } = await requestRecordingPermissionsAsync();
      if (!granted) {
        toast('Allow Maple to use the microphone to record a voice note.');
        return false;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      session.begin(() => recorder.record());
      // The page was left while the phone was asking.
      if (!session.allowed()) {
        await setAudioModeAsync({ allowsRecording: false });
        return false;
      }
      setPaused(false);
      return true;
    } catch {
      toast('Could not start recording. Please try again.');
      return false;
    }
  };

  const stop = async (): Promise<Recording | null> => {
    const durationMs = state.durationMillis;
    session.stop();
    setPaused(false);
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false });
    } catch {
      toast('Could not finish the recording. Please try again.');
      return null;
    }
    return recorder.uri ? { uri: recorder.uri, durationMs, type, ending } : null;
  };

  const resume = () => {
    session.begin(() => recorder.record());
    setPaused(false);
  };

  return { recording: state.isRecording || paused, paused, elapsedMs: state.durationMillis, start, stop, pause: () => session.stop(), resume };
}
