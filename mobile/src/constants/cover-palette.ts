// Its own file, so only the pages that draw it download it (npm run check:bundle).
/**
 * Maple Editions: the deep grounds, line-art accents and title ink of the library's generated book covers
 * (features/learner/library/cover). Deep and academic, never purple; every accent shows on every ground (3:1)
 * and the title reads on all of them (4.5:1).
 */
export const CoverPalette = {
  grounds: ['#1F3B33', '#4A2030', '#1C2C4C', '#16404A', '#4A2D1E', '#2A3446'],
  accents: ['#E8C170', '#F2937F', '#9AD8C2', '#86C5E6', '#F5B38A', '#E9D9B0'],
  ink: '#F6F1E7',
  /** The small capitals at the top and foot of a cover. */
  label: '#D9D2C3',
} as const;
