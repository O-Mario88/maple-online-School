/**
 * Q&A with Learners' colours, read off the Dec 2026 mockups: a deep navy sidebar, a bright blue for the
 * active item and actions, a near-white page, and the soft chip and avatar tints.
 */
import type { AvatarTone } from '@/lib/network/review';

export const Qa = {
  navy: '#08143A',
  navyLine: '#2B3759',
  navyBadge: '#2F3C64',
  navLabel: '#8E98BB',
  onNavy: '#F1F3FA',
  white: '#FFFFFF',
  page: '#F7F9FD',
  card: '#FFFFFF',
  line: '#E3E7EF',
  lineSoft: '#EDF0F5',
  ink: '#0E1330',
  body: '#2B3048',
  muted: '#646B82',
  chip: '#EDF0F5',
  blue: '#2659F1',
  blueDeep: '#1C43BE',
  blueSoft: '#E8EEFD',
  blueText: '#2349E6',
  green: '#2E7D32',
  greenDot: '#22A04B',
  greenSoft: '#EAF6EC',
  greenBox: '#EDF7EF',
  amber: '#E39B26',
  amberText: '#A86B1D',
  amberSoft: '#FDF6E8',
  amberLine: '#EDD3A3',
  grey: '#B9BFCC',
  red: '#EF3B3B',
  banner: '#F4F7FD',
  track: '#E6EAF2',
} as const;

export const AVATAR_TONES: Readonly<Record<AvatarTone, { bg: string; fg: string }>> = {
  blue: { bg: '#E6EEFD', fg: '#2B57D6' },
  purple: { bg: '#F0EAFB', fg: '#6E45D8' },
  green: { bg: '#E1EFE3', fg: '#2A6B36' },
  amber: { bg: '#FCF0DC', fg: '#A3661B' },
};
