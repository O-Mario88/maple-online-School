import { Platform } from 'react-native';

/**
 * A line height after scaling. The phone apps take a whole number: iOS measures a paragraph of fractional lines a hair
 * short, leaves its last line out and lets the one before run off the edge. Browsers have no such fault, so the web keeps
 * the exact tenth.
 */
export const scaledLineHeight = (height: number): number => (Platform.OS === 'web' ? Math.round(height * 10) / 10 : Math.round(height));
