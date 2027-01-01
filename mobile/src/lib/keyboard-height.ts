import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/** How much of the screen's foot the iPhone's keyboard covers; 0 while it is away, in a browser, and on Android, where the app's root makes the room. */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const shown = Keyboard.addListener('keyboardWillShow', (e) => setHeight(e.endCoordinates.height));
    const gone = Keyboard.addListener('keyboardWillHide', () => setHeight(0));
    return () => {
      shown.remove();
      gone.remove();
    };
  }, []);
  return height;
}
