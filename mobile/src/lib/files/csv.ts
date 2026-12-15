/** A CSV value, quoted when it holds a comma, quote or line break. */
function cell(v: string | number): string {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Lines of values as CSV, one line each, ending in a line break. */
export const csv = (lines: readonly (readonly (string | number)[])[]): string => `${lines.map((l) => l.map(cell).join(',')).join('\n')}\n`;
