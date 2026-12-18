/**
 * Recording a voice note for feedback with the device's microphone (expo-audio): asks for the microphone
 * the first time, and gives back the recording and how long it is.
 */
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';

import { toast } from '@/lib/toast';

export interface Recording {
  uri: string;
  durationMs: number;
}

const TICK_MS = 250;

export function useVoiceNote() {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, TICK_MS);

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
      return true;
    } catch {
      toast('Could not start recording. Please try again.');
      return false;
    }
  };

  const stop = async (): Promise<Recording | null> => {
    const durationMs = state.durationMillis;
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false });
    } catch {
      toast('Could not finish the recording. Please try again.');
      return null;
    }
    return recorder.uri ? { uri: recorder.uri, durationMs } : null;
  };

  return { recording: state.isRecording, elapsedMs: state.durationMillis, start, stop };
}
