/** A share of a total, "81.4%"; "0.0%" while there is no total to take a share of. */
export const sharePercent = (part: number, whole: number): string => `${(whole ? (part / whole) * 100 : 0).toFixed(1)}%`;
