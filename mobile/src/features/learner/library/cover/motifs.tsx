/**
 * The line drawings on Maple Editions covers, each in a 100 × 100 box: graphs, apparatus, maps and the like, drawn as
 * fine accent lines in the manner of an engraved academic cover.
 */
import type { ReactElement } from 'react';
import { Circle, Ellipse, G, Line, Path, Polyline, Rect } from 'react-native-svg';

import type { Motif } from './cover-style';

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const HAIR = 0.6;
const FINE = 0.9;
const BOLD = 2.2;

/** Faint graph-paper axes behind the mathematics drawings. */
function Axes({ c }: { c: string }) {
  return (
    <G stroke={c} strokeWidth={HAIR} opacity={0.35}>
      {range(9).map((i) => (
        <Line key={`v${i}`} x1={10 + i * 10} y1={8} x2={10 + i * 10} y2={92} />
      ))}
      {range(9).map((i) => (
        <Line key={`h${i}`} x1={8} y1={10 + i * 10} x2={92} y2={10 + i * 10} />
      ))}
      <Line x1={50} y1={4} x2={50} y2={96} strokeWidth={FINE} opacity={1} />
      <Line x1={4} y1={60} x2={96} y2={60} strokeWidth={FINE} opacity={1} />
    </G>
  );
}

const curve = (f: (x: number) => number, shift = 0) =>
  range(41)
    .map((i) => {
      const x = 8 + i * 2.1;
      return `${x.toFixed(1)},${(f(x) + shift).toFixed(1)}`;
    })
    .join(' ');

function Parabola({ c }: { c: string }) {
  return (
    <G>
      <Axes c={c} />
      {range(7).map((i) => (
        <Polyline key={i} points={curve((x) => 18 + ((x - 50) ** 2) / 24, i * 1.6)} stroke={c} strokeWidth={FINE} fill="none" opacity={1 - i * 0.11} />
      ))}
      <Circle cx={50} cy={18} r={2.4} fill={c} />
    </G>
  );
}

function LineGraph({ c }: { c: string }) {
  return (
    <G>
      <Axes c={c} />
      {range(9).map((i) => (
        <Line key={i} x1={8} y1={92 - i * 1.4} x2={92} y2={18 + i * 1.4} stroke={c} strokeWidth={FINE} opacity={1 - i * 0.08} />
      ))}
      <Circle cx={50} cy={57} r={2.4} fill={c} />
    </G>
  );
}

function Sine({ c }: { c: string }) {
  return (
    <G>
      <Axes c={c} />
      {range(8).map((i) => (
        <Polyline key={i} points={curve((x) => 50 + 26 * Math.sin((x - 8) / 13.4), i * 1.5 - 5)} stroke={c} strokeWidth={FINE} fill="none" opacity={1 - i * 0.09} />
      ))}
    </G>
  );
}

function Atom({ c }: { c: string }) {
  return (
    <G stroke={c} strokeWidth={FINE} fill="none">
      {[0, 60, 120].map((a) => (
        <Ellipse key={a} cx={50} cy={50} rx={40} ry={14} transform={`rotate(${a} 50 50)`} />
      ))}
      <Circle cx={50} cy={50} r={6} fill={c} stroke="none" />
    </G>
  );
}

function Flask({ c }: { c: string }) {
  return (
    <G stroke={c} fill="none">
      <Path d="M40 12 H60 M44 12 V40 L22 86 Q20 92 27 92 H73 Q80 92 78 86 L56 40 V12" strokeWidth={BOLD} strokeLinejoin="round" />
      {range(9).map((i) => (
        <Path key={i} d={`M${27 + i * 0.6} ${66 + i * 2.6} Q50 ${58 + i * 3.4} ${73 - i * 0.6} ${66 + i * 2.6}`} strokeWidth={HAIR} />
      ))}
      <Circle cx={50} cy={28} r={2.5} strokeWidth={FINE} />
      <Circle cx={55} cy={20} r={1.8} strokeWidth={FINE} />
    </G>
  );
}

function Lattice({ c }: { c: string }) {
  const pts = range(5).flatMap((r) => range(5).map((k) => [18 + k * 16, 18 + r * 16] as const));
  return (
    <G stroke={c}>
      {range(5).map((i) => (
        <G key={i} strokeWidth={FINE}>
          <Line x1={18} y1={18 + i * 16} x2={82} y2={18 + i * 16} />
          <Line x1={18 + i * 16} y1={18} x2={18 + i * 16} y2={82} />
        </G>
      ))}
      {pts.map(([x, y], i) => (
        <Circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 4.5 : 3} fill={i % 3 === 0 ? c : 'none'} strokeWidth={FINE} />
      ))}
    </G>
  );
}

function Leaf({ c }: { c: string }) {
  return (
    <G stroke={c} fill="none" strokeWidth={HAIR}>
      <Path d="M50 8 C88 30 82 74 50 94 C18 74 12 30 50 8 Z" strokeWidth={BOLD} />
      <Line x1={50} y1={10} x2={50} y2={94} strokeWidth={FINE} />
      {range(10).map((i) => (
        <G key={i}>
          <Path d={`M50 ${22 + i * 7} Q${66 - i} ${16 + i * 7} ${76 - i * 1.6} ${14 + i * 6.4}`} />
          <Path d={`M50 ${22 + i * 7} Q${34 + i} ${16 + i * 7} ${24 + i * 1.6} ${14 + i * 6.4}`} />
        </G>
      ))}
    </G>
  );
}

function Cells({ c }: { c: string }) {
  return (
    <G stroke={c} fill="none" strokeWidth={FINE}>
      {range(4).flatMap((r) =>
        range(4).map((k) => <Circle key={`${r}${k}`} cx={20 + k * 20} cy={20 + r * 20} r={(r + k) % 3 === 0 ? 8.5 : 6} />),
      )}
      {range(4).flatMap((r) => range(4).map((k) => ((r + k) % 3 === 0 ? <Circle key={`n${r}${k}`} cx={20 + k * 20} cy={20 + r * 20} r={2.4} fill={c} stroke="none" /> : null)))}
    </G>
  );
}

function Compass({ c }: { c: string }) {
  return (
    <G stroke={c} fill="none">
      <Circle cx={50} cy={50} r={38} strokeWidth={FINE} />
      <Circle cx={50} cy={50} r={32} strokeWidth={HAIR} strokeDasharray="1.5 2.5" />
      {range(36).map((i) => {
        const a = (i * Math.PI) / 18;
        const r2 = i % 9 === 0 ? 30 : 34;
        return <Line key={i} x1={50 + 38 * Math.cos(a)} y1={50 + 38 * Math.sin(a)} x2={50 + r2 * Math.cos(a)} y2={50 + r2 * Math.sin(a)} strokeWidth={HAIR} />;
      })}
      <Path d="M50 16 L57 50 L50 84 L43 50 Z" fill={c} stroke="none" />
      <Path d="M16 50 L50 44 L84 50 L50 56 Z" strokeWidth={FINE} />
    </G>
  );
}

function Mountains({ c }: { c: string }) {
  return (
    <G stroke={c} fill="none" strokeWidth={HAIR}>
      <Circle cx={68} cy={30} r={12} fill={c} stroke="none" opacity={0.9} />
      {range(10).map((i) => (
        <Polyline key={i} points={`6,${90 - i} 30,${46 + i * 3} 46,${66 + i * 1.6} 64,${38 + i * 3.6} 94,${90 - i}`} />
      ))}
    </G>
  );
}

function Arches({ c }: { c: string }) {
  return (
    <G stroke={c} fill="none" strokeWidth={FINE}>
      <Path d="M10 30 L50 12 L90 30 Z" strokeWidth={BOLD} strokeLinejoin="round" />
      {range(6).map((i) => (
        <Line key={i} x1={18 + i * 12.8} y1={34} x2={18 + i * 12.8} y2={82} />
      ))}
      {range(6).map((i) => (
        <Line key={`b${i}`} x1={21 + i * 12.8} y1={34} x2={21 + i * 12.8} y2={82} strokeWidth={HAIR} />
      ))}
      <Line x1={8} y1={86} x2={92} y2={86} strokeWidth={BOLD} />
    </G>
  );
}

function Nib({ c, g }: { c: string; g: string }) {
  return (
    <G stroke={c}>
      <Path d="M50 10 L72 44 L62 74 H38 L28 44 Z" fill={c} stroke="none" opacity={0.9} />
      <Line x1={50} y1={14} x2={50} y2={52} strokeWidth={BOLD} stroke={g} />
      <Circle cx={50} cy={54} r={3.2} fill={g} stroke="none" />
      {range(6).map((i) => (
        <Line key={i} x1={36} y1={78 + i * 2.6} x2={64} y2={78 + i * 2.6} strokeWidth={FINE} />
      ))}
    </G>
  );
}

function OpenBook({ c }: { c: string }) {
  return (
    <G stroke={c} fill="none" strokeWidth={HAIR}>
      {range(12).map((i) => (
        <G key={i}>
          <Path d={`M50 ${30 + i * 4} Q30 ${18 + i * 4} 8 ${26 + i * 4}`} />
          <Path d={`M50 ${30 + i * 4} Q70 ${18 + i * 4} 92 ${26 + i * 4}`} />
        </G>
      ))}
      <Line x1={50} y1={28} x2={50} y2={78} strokeWidth={FINE} />
    </G>
  );
}

function Circuit({ c }: { c: string }) {
  return (
    <G stroke={c} strokeWidth={FINE} fill="none">
      {range(5).map((i) => (
        <Line key={`h${i}`} x1={14} y1={18 + i * 16} x2={86} y2={18 + i * 16} />
      ))}
      {range(5).map((i) => (
        <Line key={`v${i}`} x1={14 + i * 18} y1={18} x2={14 + i * 18} y2={82} strokeDasharray="2 3" />
      ))}
      {range(25).map((i) => {
        const x = 14 + (i % 5) * 18;
        const y = 18 + Math.floor(i / 5) * 16;
        return i % 4 === 0 ? <Rect key={i} x={x - 4} y={y - 4} width={8} height={8} fill={c} /> : <Circle key={i} cx={x} cy={y} r={2.6} />;
      })}
    </G>
  );
}

function Rays({ c }: { c: string }) {
  return (
    <G stroke={c} strokeWidth={HAIR}>
      {range(40).map((i) => {
        const a = (i * Math.PI) / 20;
        return <Line key={i} x1={50 + 12 * Math.cos(a)} y1={50 + 12 * Math.sin(a)} x2={50 + (i % 2 ? 36 : 42) * Math.cos(a)} y2={50 + (i % 2 ? 36 : 42) * Math.sin(a)} />;
      })}
      <Circle cx={50} cy={50} r={9} fill={c} stroke="none" />
    </G>
  );
}

function Bars({ c }: { c: string }) {
  return (
    <G stroke={c}>
      {range(9).map((i) => (
        <Rect key={i} x={10 + i * 9} y={86 - (12 + i * 7.5)} width={5} height={12 + i * 7.5} fill={c} opacity={0.4 + i * 0.07} stroke="none" />
      ))}
      <Line x1={6} y1={88} x2={94} y2={88} strokeWidth={FINE} />
      <Polyline points={range(9).map((i) => `${12.5 + i * 9},${70 - i * 7}`).join(' ')} fill="none" strokeWidth={FINE} />
    </G>
  );
}

function Check({ c }: { c: string }) {
  return (
    <G stroke={c} fill="none">
      {range(6).map((i) => (
        <Line key={i} x1={14} y1={22 + i * 11} x2={86} y2={22 + i * 11} strokeWidth={HAIR} opacity={0.6} />
      ))}
      <Polyline points="24,52 42,74 80,22" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
    </G>
  );
}

function Rings({ c }: { c: string }) {
  return (
    <G stroke={c} fill="none" strokeWidth={HAIR}>
      {range(14).map((i) => (
        <Ellipse key={i} cx={50} cy={50} rx={38} ry={22} transform={`rotate(${i * 13} 50 50)`} />
      ))}
      <Circle cx={50} cy={50} r={7} fill={c} stroke="none" />
    </G>
  );
}

export const MOTIF_ART: Readonly<Record<Motif, (p: { c: string; g: string }) => ReactElement>> = {
  parabola: Parabola,
  line: LineGraph,
  sine: Sine,
  atom: Atom,
  flask: Flask,
  lattice: Lattice,
  leaf: Leaf,
  cells: Cells,
  compass: Compass,
  mountains: Mountains,
  arches: Arches,
  nib: Nib,
  book: OpenBook,
  circuit: Circuit,
  rays: Rays,
  bars: Bars,
  check: Check,
  rings: Rings,
};
