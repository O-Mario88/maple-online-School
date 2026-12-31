import { Maple } from '@/constants/maple';

import { escapeHtml, qrSvg } from './claim-cards';
import type { NewBadge } from './learners';

/** "ABCDEFGHJK23" as "ABCD EFGH JK23", as Classroom login shows it: easier to read off a badge. */
export const grouped = (code: string) => code.replace(/(.{4})(?=.)/g, '$1 ');

const STYLE = `body{font-family:Arial,Helvetica,sans-serif;color:${Maple.navy};margin:24px}
h1{font-size:18px;margin:0 0 4px}p.lead{font-size:12px;color:${Maple.muted};margin:0 0 16px}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:12px}
.card{border:1px dashed ${Maple.borderStrong};border-radius:10px;padding:14px;display:flex;gap:14px;align-items:center;break-inside:avoid}
.card svg{width:112px;height:112px;flex:none}.name{font-weight:700;font-size:15px}.meta{font-size:12px;color:${Maple.muted};margin-top:2px}
.code{font:700 17px/1.2 monospace;letter-spacing:1px;margin-top:8px}.how{font-size:11px;color:${Maple.muted};margin-top:6px}
@media print{body{margin:8mm}}`;

/** The sign-in badges as a page to print: each learner's code (as a QR code and in letters) and PIN. */
export function badgeSheetHtml(badges: readonly NewBadge[], { school, origin }: { school: string; origin: string }): string {
  const site = origin.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const where = site ? `${site}/qr-login` : 'Classroom login in the Maple app';
  const body = badges
    .map(
      (b) =>
        `<div class="card">${qrSvg(b.badge)}<div><div class="name">${escapeHtml(b.name)}</div><div class="meta">${[b.class, school].filter(Boolean).map(escapeHtml).join(' · ')}</div><div class="code">${grouped(b.badge)}</div><div class="code">PIN ${b.pin}</div><div class="how">Sign in at ${escapeHtml(where)}. Keep this badge to yourself.</div></div></div>`,
    )
    .join('');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Sign-in badges · ${escapeHtml(school)}</title><style>${STYLE}</style></head><body><h1>Sign-in badges</h1><p class="lead">${escapeHtml(school)}: cut along the dashed lines and give each learner their own. Anyone holding a badge can sign in as that learner.</p><div class="cards">${body}</div></body></html>`;
}
