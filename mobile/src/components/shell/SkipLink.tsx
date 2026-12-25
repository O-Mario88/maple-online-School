import { useState } from 'react';
import { type GestureResponderEvent, Platform, Pressable, StyleSheet, Text } from 'react-native';

import { Maple } from '@/constants/maple';

import { MAIN_ID, skipTarget } from './skip-target';

/**
 * "Skip to main content" (audit D-41, WCAG 2.4.1 Bypass blocks): the first thing Tab reaches on every web page, so a
 * keyboard user can pass the menu. Out of sight until it has focus; pressing it moves focus to the page's main region.
 * The iOS and Android apps have no Tab order to bypass, so it draws nothing there.
 */
export function SkipLink() {
  const [shown, setShown] = useState(false);
  if (Platform.OS !== 'web') return null;
  const skip = (e: GestureResponderEvent) => {
    e.preventDefault();
    // A page the visitor came from can stay in the document, hidden: only a shown region counts.
    const rendered = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].find((el) => el.getClientRects().length > 0) ?? null;
    const target = skipTarget(rendered);
    if (!target) return;
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus();
  };
  return (
    <Pressable
      role="link"
      {...HREF}
      onPress={skip}
      onFocus={() => setShown(true)}
      onBlur={() => setShown(false)}
      style={[styles.link, shown ? styles.shown : styles.hidden]}
    >
      <Text style={styles.label}>Skip to main content</Text>
    </Pressable>
  );
}

/** React Native Web draws a pressable with href as a real link; the type has no web-only props. */
const HREF: object = { href: `#${MAIN_ID}` };

const styles = StyleSheet.create({
  link: {
    position: 'absolute',
    zIndex: 1000,
    backgroundColor: Maple.blue,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  label: { color: Maple.surface, fontSize: 14, fontWeight: '600' },
  shown: { top: 8, left: 8 },
  // Off screen rather than hidden, so it stays in the Tab order and is read out.
  hidden: { top: -100, left: 8 },
});
