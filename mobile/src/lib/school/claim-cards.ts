import { toQR } from 'toqr';

import { Maple } from '@/constants/maple';
import { monthDayYear } from '@/lib/format/dates';
import type { ClaimCard } from '@/lib/school/roster-import-queries';

/** The blank modules a QR code needs around it to be read. */
const QUIET = 4;

/** What a card's QR code opens: the claim page with the code filled in, or the bare code where Maple has no site address. */
export function claimLink(code: string, origin: string): string {
  const site = origin.replace(/\/+$/, '');
  return site ? `${site}/claim-child?code=${encodeURIComponent(code)}` : code;
}

/** A QR code for the text, as an SVG: one path of dark modules, a module to a unit, on a white quiet zone. */
export function qrSvg(text: string): string {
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
  const size = side + QUIET * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="${Maple.white}"/><path fill="${Maple.navyDeep}" d="${runs.join('')}"/></svg>`;
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const STYLE = `body{font-family:Arial,Helvetica,sans-serif;color:${Maple.navy};margin:24px}
h1{font-size:18px;margin:0 0 4px}p.lead{font-size:12px;color:${Maple.muted};margin:0 0 16px}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:12px}
.card{border:1px dashed ${Maple.borderStrong};border-radius:10px;padding:14px;display:flex;gap:14px;align-items:center;break-inside:avoid}
.card svg{width:112px;height:112px;flex:none}.name{font-weight:700;font-size:15px}.meta{font-size:12px;color:${Maple.muted};margin-top:2px}
.code{font:700 18px/1.2 monospace;letter-spacing:2px;margin-top:8px}.how{font-size:11px;color:${Maple.muted};margin-top:6px}
@media print{body{margin:8mm}}`;

/**
 * The Parent Claim cards as a page to print: each learner's card carries a QR code that opens Maple's claim page with
 * the code filled in, the code itself for typing, and the day it stops working.
 */
export function claimCardsHtml(cards: readonly ClaimCard[], { school, origin }: { school: string; origin: string }): string {
  const site = origin.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const where = site ? `${site}/claim-child` : 'Link a child in the Maple app';
  const body = cards
    .map((c) => {
      const link = claimLink(c.code, origin);
      return `<div class="card">${qrSvg(link)}<div><div class="name">${escape(c.learner)}</div><div class="meta">${escape(c.class)} · ${escape(school)}</div><div class="code">${escape(c.code)}</div><div class="meta">Use by ${monthDayYear(c.expires_at)}</div><div class="how">Scan to link your child on Maple, or type the code at ${escape(where)}.</div></div></div>`;
    })
    .join('');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Parent Claim cards · ${escape(school)}</title><style>${STYLE}</style></head><body><h1>Parent Claim cards</h1><p class="lead">${escape(school)}: cut along the dashed lines and give each family their child's card.</p><div class="cards">${body}</div></body></html>`;
}
