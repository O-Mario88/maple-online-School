/**
 * Props that hide something drawn for the eye from screen readers: an icon, or the initials in an
 * avatar circle that only repeat the name beside them. On the web it is aria-hidden; on phones the
 * native props. Spread onto the element: `<View {...HIDDEN}>`.
 */
import { Platform } from 'react-native';

export const HIDDEN = Platform.OS === 'web' ? { 'aria-hidden': true } : { accessible: false, importantForAccessibility: 'no-hide-descendants' as const };

/**
 * The reverse: a mark drawn for the eye that a screen reader should say, such as the dot or tint on
 * an unread row. Inside a row read by its own words, it adds "Unread" to them.
 */
export const UNREAD = { accessible: true, accessibilityRole: 'image', accessibilityLabel: 'Unread' } as const;
