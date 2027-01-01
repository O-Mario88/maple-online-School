import * as DocumentPicker from 'expo-document-picker';
import { Platform } from 'react-native';

/**
 * Opens the device's files and gives those chosen, none when the person changes their mind. An iPhone lets the app
 * read only a copy of its own. Android lets it read the file where it lies, so a long video is not kept twice, and
 * Expo Go can read it too: it shuts an app out of the folder the copies go to.
 */
export async function chooseFiles(types: readonly string[], many = false): Promise<DocumentPicker.DocumentPickerAsset[]> {
  const picked = await DocumentPicker.getDocumentAsync({ type: [...types], copyToCacheDirectory: Platform.OS !== 'android', multiple: many });
  return picked.canceled ? [] : picked.assets;
}
