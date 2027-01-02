import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, StyleSheet, View, type ViewProps } from 'react-native';

/**
 * A page that ends in a box to type in, such as a conversation. On an iPhone the keyboard slides over the page, so this
 * keeps as much room at its foot as the keyboard covers. It measures the page on the screen: React Native's own
 * KeyboardAvoidingView takes the page to start at the top of the screen, which is wrong under Maple's top bar. A browser
 * makes the room itself, and on Android the app's root does (KeyboardRoom).
 */
export function AboveKeyboard({ style, children, ...props }: ViewProps) {
  const page = useRef<ComponentRef<typeof View>>(null);
  const [covered, setCovered] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const moved = Keyboard.addListener('keyboardWillChangeFrame', (e) => {
      page.current?.measureInWindow((_x, y, _width, height) => setCovered(Math.max(0, y + height - e.endCoordinates.screenY)));
    });
    const gone = Keyboard.addListener('keyboardWillHide', () => setCovered(0));
    return () => {
      moved.remove();
      gone.remove();
    };
  }, []);
  return (
    <View {...props} ref={page} style={StyleSheet.flatten([style, { paddingBottom: covered }])}>
      {children}
    </View>
  );
}
