// Its own file, so only the pages that draw it download it (npm run check:bundle).
/**
 * Q&A with Learners' colours, read off its Dec 2026 mockups: a deep navy sidebar, a bright blue for the active item
 * and actions, a near-white page, the soft chip tints, a voice note's recording tint and the avatar tints.
 */
export const QaPalette = {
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
  // The darker amber of Maple's tokens: the design's #A86B1D read too faint on the soft amber.
  amberText: '#8A5206',
  amberSoft: '#FDF6E8',
  amberLine: '#EDD3A3',
  grey: '#B9BFCC',
  red: '#EF3B3B',
  banner: '#F4F7FD',
  track: '#E6EAF2',
  recordingLine: '#F6C4C4',
  recordingTint: '#FDEEEE',
  recordingText: '#B42323',
} as const;

export const QaAvatarTones = {
  blue: { bg: '#E6EEFD', fg: '#2B57D6' },
  teal: { bg: '#DFF6F3', fg: '#0B7A6E' },
  green: { bg: '#E1EFE3', fg: '#2A6B36' },
  amber: { bg: '#FCF0DC', fg: '#A3661B' },
} as const;
