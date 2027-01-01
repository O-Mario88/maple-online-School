import { type ComponentRef, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Room for the keyboard under everything drawn. Since Android draws apps from edge to edge, its keyboard slides over
 * the page instead of shortening it, and a person typed without seeing the box (Android 16, 1 Jan 2027). This shortens
 * what it holds by what the keyboard covers; Android's own scrolls then bring the box being typed in into view. While the
 * keyboard is up Android also counts it as the phone's bottom edge, so what this holds is told there is none to clear.
 */
export function KeyboardRoom({ children }: { children: ReactNode }) {
  const whole = useRef<ComponentRef<typeof View>>(null);
  const [covered, setCovered] = useState(0);
  const edges = useSafeAreaInsets();
  const inside = useMemo(() => (covered > 0 ? { ...edges, bottom: 0 } : edges), [covered, edges]);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', (e) => {
      // Not measureInWindow: on Android it counts from under the status bar, and the keyboard from the top of the glass.
      whole.current?.measure((_x, _y, _width, height, _left, top) => setCovered(Math.max(0, top + height - e.endCoordinates.screenY)));
    });
    const gone = Keyboard.addListener('keyboardDidHide', () => setCovered(0));
    return () => {
      shown.remove();
      gone.remove();
    };
  }, []);
  return (
    <View ref={whole} testID="keyboard-room" collapsable={false} style={[styles.whole, { paddingBottom: covered }]}>
      <SafeAreaInsetsContext.Provider value={inside}>{children}</SafeAreaInsetsContext.Provider>
    </View>
  );
}

const styles = StyleSheet.create({ whole: { flex: 1 } });
