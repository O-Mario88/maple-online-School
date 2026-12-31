/**
 * Recording a voice note for feedback with the device's microphone (expo-audio): asks for the microphone
 * the first time, and gives back the recording and how long it is.
 */
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';

import { useState } from 'react';

import { toast } from '@/lib/toast';

export interface Recording {
  uri: string;
  durationMs: number;
}

const TICK_MS = 250;

export function useVoiceNote() {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, TICK_MS);
  const [paused, setPaused] = useState(false);

  const start = async (): Promise<boolean> => {
    try {
      const { granted } = await requestRecordingPermissionsAsync();
      if (!granted) {
        toast('Allow Maple to use the microphone to record a voice note.');
        return false;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setPaused(false);
      return true;
    } catch {
      toast('Could not start recording. Please try again.');
      return false;
    }
  };

  const stop = async (): Promise<Recording | null> => {
    const durationMs = state.durationMillis;
    setPaused(false);
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false });
    } catch {
      toast('Could not finish the recording. Please try again.');
      return null;
    }
    return recorder.uri ? { uri: recorder.uri, durationMs } : null;
  };

  const pause = () => {
    recorder.pause();
    setPaused(true);
  };

  const resume = () => {
    recorder.record();
    setPaused(false);
  };

  return { recording: state.isRecording || paused, paused, elapsedMs: state.durationMillis, start, stop, pause, resume };
}
