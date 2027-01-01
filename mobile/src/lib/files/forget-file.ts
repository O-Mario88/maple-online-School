import { File } from 'expo-file-system';

/** Phones: clears a file the app made and no longer needs. One that is already gone is no matter. Web: forget-file.web.ts. */
export function forgetFile(uri: string): void {
  try {
    new File(uri).delete();
  } catch {
    // Already cleared, by the phone or by an earlier call.
  }
}
