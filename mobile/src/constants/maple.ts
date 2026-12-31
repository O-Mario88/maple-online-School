/**
 * The Maple Design System's single source of truth: colour, type, spacing,
 * radius and control sizes. Every other token file (theme.ts, the public
 * Brand palette, the portal and Maple Command tokens) derives from this one,
 * and pages take their values from those, never from hex literals.
 *
 * This file has no imports, so plain-logic tests can load it.
 */

/**
 * Maple Blue is the only primary accent: a deep slate blue (Edwin's pick,
 * 6 Nov 2026), with white text at 9:1. Purple is not a Maple colour.
 */
export const Maple = {
  blue: '#2D4A6E',
  blueHover: '#223A58',
  /** Text and icons in blue on a light background (AA on white and blueSoft). */
  blueText: '#2D4A6E',
  blueSoft: '#EEF2F7',
  blueSelected: '#E2E9F2',
  blueLine: '#B8C6D8',
  /** Brand surfaces such as the command sidebar and hero panels. */
  navyDeep: '#0B1A3F',
  /** Secondary text on a Maple Blue panel (6:1). */
  onBlueMuted: '#C9D4E2',
  /** Hairlines and inset panels on a Maple Blue panel. */
  onBlueLine: 'rgba(255, 255, 255, 0.18)',
  onBlueTint: 'rgba(255, 255, 255, 0.08)',

  navy: '#101E45',
  body: '#253553',
  /** Secondary text; 4.5:1 or more on white and on every soft tint (blueSoft, successSoft, errorSoft, the teal tile). */
  secondary: '#596880',
  /** Placeholders and quiet captions; meets AA on white for 13px and up. */
  muted: '#667085',
  /** Decorative icons, dividers and inactive dots; never for text that must be read. */
  faint: '#98A2B3',

  canvas: '#F6F8FC',
  surface: '#FFFFFF',
  subtle: '#F8FAFD',
  border: '#E2E8F0',
  borderStrong: '#CBD5E1',

  disabledSurface: '#E9EDF3',
  disabledText: '#98A2B3',
  disabledBorder: '#DDE3EB',

  success: '#159947',
  successText: '#0F7A38',
  successSoft: '#E7F6EC',
  warning: '#D97706',
  warningText: '#A15C07',
  warningSoft: '#FEF3E2',
  error: '#DC3545',
  errorText: '#B42318',
  errorSoft: '#FDECEE',
  errorBorder: '#F1B8B3',

  // Accent: the warm gold for the one main action on a dark Maple Blue surface (a hero), and its rule.
  goldSoft: '#F5DFA9',
  goldHover: '#EDCF86',
  gold: '#C9952E',
  // The selected row in a list beside an accent (the open conversation).
  goldTint: '#FBF1DC',

  // The app store badges' own colours (their brand guidelines), used only by StoreButtons.
  storeGround: '#000000',
  storeLine: '#A6A6A6',
  playBlue: '#00A0FF',
  playGreen: '#00E676',
  playYellow: '#FFC400',
  playRed: '#FF3A44',

  // Payment providers' own colours, used only for their marks on the Settlements page.
  mtnYellow: '#FFCC00',
  airtelRed: '#E40000',
  flutterwaveNavy: '#1B1F3B',
  flutterwaveGold: '#F5A623',
  stripePurple: '#635BFF',

  white: '#FFFFFF',
  overlay: 'rgba(16, 30, 69, 0.45)',
} as const;

export type MapleColor = keyof typeof Maple;

/**
 * Categorical colours for charts and subject markers, where several series
 * must be told apart. Never use them for buttons, tabs or links.
 */
export const Categorical = {
  blue: '#2D4A6E',
  sky: '#6F93BD',
  teal: '#0E9384',
  green: '#159947',
  amber: '#D97706',
  red: '#DC3545',
  slate: '#617089',
  navy: '#101E45',
} as const;

/** Users & Growth's charts and marks (Edwin's references, 21 Dec 2026): teal bars, amber where people are lost, soft tints. */
export const Growth = {
  teal: '#1AADA9',
  tealLight: '#3AC5BB',
  tealDeep: '#147987',
  tealEnd: '#0FB4A2',
  tealText: '#0C7F73',
  amber: '#F7C452',
  amberBar: '#E9A133',
  amberFill: '#FBCF67',
  amberSoft: '#FBF1DC',
  amberTint: '#FFEFCB',
  amberText: '#8A5206',
  mint: '#DCF7EC',
  mintText: '#0B6B4B',
  mintDot: '#0A7C57',
  chip: '#E4EAF2',
  track: '#EDF2F6',
  daily: '#E2A03F',
  weekly: '#4A7FC6',
  monthly: '#3A9E94',
  /** Retention's cohort table: the share still here on days 1, 7, 14, 30, 60, 90 and in the second term. */
  heat: ['#1A5A7A', '#287BA1', '#7AC7EC', '#A1DAFA', '#BAE6FC', '#CFEEFD', '#CEECFD'],
  heatPhone: ['#126892', '#437C98', '#80AEC4', '#97BCCF', '#B5CFDC', '#C9DDE6'],
  heatRule: '#D5DBE5',
  school: '#1B9A8E',
  schoolLabel: '#0B7A70',
  independent: '#D69817',
  independentLabel: '#A0690A',
  terms: ['#21ADA5', '#44B5AC', '#0B9B92', '#077771'],
  avatars: ['#D4F3E7', '#DDE3F8', '#D6EDFD', '#FDEBBF', '#DDF3E9', '#C9E8FE', '#B9E2FA', '#FCE4D4'],
  avatarsPhone: ['#E1ECFC', '#CEEFE8'],
  /** Regions' map, its marks and the health of Maple's servers. */
  land: '#D3DAE5',
  market: '#D4E9E6',
  marketFar: '#A6E5D4',
  people: '#14AC88',
  bands: ['#8EDECB', '#7BD9C3', '#6AD3B8', '#14AC88'],
  picked: '#2F6BD8',
  note: '#132642',
  tile: '#D9F9F0',
  tileIcon: '#0F8F74',
  rise: '#0B8261',
  demand: '#17AA8C',
  head: '#EAEEF4',
  slow: '#C27D33',
} as const;

/**
 * The book reader's own colours: the three highlight colours a learner picks (see-through, so the words
 * show through) with a solid swatch for each, a search hit, a selection, and the three reading
 * appearances (the desk around the pages and the paper). Night inverts the page itself, so its paper
 * is only seen while a page is still being drawn.
 */
export const Reader = {
  highlight: { yellow: 'rgba(250, 204, 21, 0.36)', green: 'rgba(34, 197, 94, 0.28)', blue: 'rgba(96, 165, 250, 0.32)' },
  swatch: { yellow: '#EAB308', green: '#16A34A', blue: '#3B82F6' },
  searchHit: 'rgba(217, 119, 6, 0.38)',
  selection: 'rgba(45, 74, 110, 0.28)',
  desk: { light: '#E6ECF4', sepia: '#E6DAC0', dark: '#0F1724' },
  paper: { light: '#FFFFFF', sepia: '#F8F0DE', dark: '#1B2433' },
  pageShadow: 'rgba(16, 30, 69, 0.14)',
} as const;

/** The pens a learner can write their work with; each reads at 4.5:1 or more on white. */
export const Pen = {
  blue: '#1D4ED8',
  red: '#B42318',
  green: '#0F7A38',
  orange: '#B45309',
  purple: '#6D28D9',
  grey: '#596880',
} as const;

/** The tinted tiles that mark a study squad's subject and an event's kind (Edwin's mockups of 24 Dec 2026); each icon reads at 4.5:1 on its tint. */
export const MarkTile = {
  green: { bg: '#E3F5EA', fg: '#0F7A38' },
  purple: { bg: '#EEE9FC', fg: '#6D28D9' },
  peach: { bg: '#FDEBDD', fg: '#B45309' },
  blue: { bg: '#E4EEFB', fg: '#2D4A6E' },
  gold: { bg: '#FBF1DC', fg: '#8A5206' },
  red: { bg: '#FDECEE', fg: '#B42318' },
} as const;

/** 4px spacing scale. */
export const Space = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  xxxl: 40,
  huge: 48,
} as const;

/**
 * Corner radii. Buttons, inputs and search are rounded rectangles (never
 * pills); cards are softer. `pill` is only for badges, chips and avatars.
 */
export const Radii = {
  control: 8,
  controlLarge: 10,
  /** A card, as on the Accounting page (the design standard for every page). */
  card: 16,
  /** A tinted figure tile, as on the Accounting page. */
  tile: 14,
  panel: 16,
  pill: 999,
} as const;

/** Control heights: 40 on desktop, 44-48 for touch and large actions. */
export const ControlHeight = { compact: 32, standard: 40, touch: 44, large: 48, search: 44 } as const;

/** Icon sizes and the one stroke width every interface icon uses. */
export const IconSize = { inline: 16, standard: 20, section: 24, feature: 28 } as const;
export const IconStroke = 1.85;

/** Tab indicator: blue text and a 3px blue underline. */
export const TabIndicator = { thickness: 3 } as const;

/** Semantic type roles (Inter). */
export const TypeScale = {
  pageTitle: { fontSize: 28, lineHeight: 36, fontWeight: '700', letterSpacing: -0.4 },
  sectionTitle: { fontSize: 20, lineHeight: 28, fontWeight: '700', letterSpacing: -0.2 },
  cardTitle: { fontSize: 16, lineHeight: 24, fontWeight: '600' },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400' },
  bodySecondary: { fontSize: 14, lineHeight: 20, fontWeight: '400' },
  nav: { fontSize: 14, lineHeight: 20, fontWeight: '500' },
  button: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '500' },
  kpi: { fontSize: 26, lineHeight: 32, fontWeight: '700', letterSpacing: -0.4 },
  meta: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
  // The public site's larger editorial sizes (the Curriculums page and other photo heroes).
  heroTitle: { fontSize: 56, lineHeight: 62, fontWeight: '700', letterSpacing: -1.2 },
  heroTitlePhone: { fontSize: 34, lineHeight: 40, fontWeight: '700', letterSpacing: -0.6 },
  displayTitle: { fontSize: 40, lineHeight: 48, fontWeight: '700', letterSpacing: -0.8 },
  // A stacked headline set tight, its lines closer than its size (the For Schools hero).
  displayStack: { fontSize: 44, lineHeight: 42, fontWeight: '800', letterSpacing: -1 },
  displayTitlePhone: { fontSize: 28, lineHeight: 35, fontWeight: '700', letterSpacing: -0.4 },
  displayCard: { fontSize: 21, lineHeight: 28, fontWeight: '700', letterSpacing: -0.2 },
  lead: { fontSize: 18, lineHeight: 27, fontWeight: '400' },
  eyebrow: { fontSize: 14, lineHeight: 20, fontWeight: '600', letterSpacing: 1.4 },
} as const;
