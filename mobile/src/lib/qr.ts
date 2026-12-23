import { toQR } from 'toqr';

/** The blank squares a QR code needs around it to be read. */
const QUIET = 4;

export interface QrPath {
  /** The side of the whole code, quiet zone included, a square to a unit. */
  size: number;
  /** One SVG path of the dark squares. */
  d: string;
}

/** A QR code for the text: its dark squares as one path, a square to a unit, inside the quiet zone. */
export function qrPath(text: string): QrPath {
  const modules = toQR(text);
  const side = Math.sqrt(modules.length);
  const runs: string[] = [];
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; ) {
      if (!modules[y * side + x]) {
        x++;
        continue;
      }
      const start = x;
      while (x < side && modules[y * side + x]) x++;
      runs.push(`M${start + QUIET} ${y + QUIET}h${x - start}v1h-${x - start}z`);
    }
  }
  return { size: side + QUIET * 2, d: runs.join('') };
}
