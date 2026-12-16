import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/**
 * Phones: writes the file the person asked for (an invoice's PDF, say) to the app's cache and opens the share sheet
 * with it, so they can save or send it. Answers why it couldn't, if it couldn't. Web: lib/files/save-file.web.ts.
 */
export async function saveFile(fileName: string, bytes: ArrayBuffer, mimeType: string): Promise<string | undefined> {
  if (!(await Sharing.isAvailableAsync())) return 'Saving files isn’t available on this device.';
  try {
    const file = new File(Paths.cache, fileName);
    file.create({ overwrite: true });
    file.write(new Uint8Array(bytes));
    await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: fileName });
    return undefined;
  } catch {
    return `Couldn’t save ${fileName}. Please try again.`;
  }
}
