import { Platform, Share } from 'react-native';

/** Copies text on the web; a phone offers it in its share sheet, which has Copy. Answers whether it worked. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (Platform.OS === 'web') await navigator.clipboard.writeText(text);
    else await Share.share({ message: text });
    return true;
  } catch {
    return false;
  }
}
