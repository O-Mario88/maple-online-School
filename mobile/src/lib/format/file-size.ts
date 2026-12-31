/** A size as the design writes it: whole KB below a megabyte (a tiny file is 1 KB), one decimal below ten of a unit. */
export function fileSize(bytes: number): string {
  if (bytes < 1e6) return `${bytes > 0 ? Math.max(1, Math.round(bytes / 1e3)) : 0} KB`;
  const [n, unit] = bytes < 1e9 ? [bytes / 1e6, 'MB'] : [bytes / 1e9, 'GB'];
  const shown = n < 10 ? Math.round(n * 10) / 10 : Math.round(n);
  return `${shown} ${unit}`;
}
