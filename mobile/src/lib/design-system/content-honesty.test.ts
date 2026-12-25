/// <reference types="node" />
/**
 * Gate G22 (content honesty): words a deployment build shows must not invent facts. The phrases are
 * the platform audit's findings (specialist/05-visual-design.md §6, H1–H11; register VD-003, SP-006,
 * SP-011, LC-003): made-up statistics, an anonymous testimonial, claims the product can't back,
 * sample-build wording and a sign-in method that doesn't exist.
 *
 * Each count is held exactly, so it may only go down: when a fix removes some, lower the number here
 * in the same change. The target for every row is 0 (the pilot needs G22 green); task T-07 removes
 * them (16-implementation-plan.md, phase 0b).
 */
import fs from 'fs';
import path from 'path';

import { shippedFiles, SRC } from '../../../test/shipped-files';

// A statistic has two digits or more: "5+ days", "2+ learners" and an ion's charge ("2+") claim nothing.
const PHRASES: readonly { name: string; pattern: RegExp; today: number }[] = [
  { name: 'statistic like "50,000+ Learners"', pattern: /\b\d[\d,]+\+\s*(learners|schools|resources|teachers|students|families|parents)\b|['"`]\d{2,3}(,\d{3})*\+['"`]/gi, today: 0 },
  { name: '"thousands of …"', pattern: /\bthousands of (learners|books|e-books|resources|schools|families|teachers)\b/gi, today: 0 },
  { name: 'anonymous testimonial ("— Parent, Kampala")', pattern: /\b(Parent|Teacher|Learner|Student|Head ?teacher), (Kampala|Entebbe|Jinja|Mbarara|Gulu|Wakiso)\b/g, today: 0 },
  { name: '"across Uganda and beyond"', pattern: /across Uganda (&|and) beyond/gi, today: 0 },
  { name: '"world-class"', pattern: /world-class/gi, today: 0 },
  { name: 'exam-board claims ("taught by examiners", "Checked every year")', pattern: /taught by examiners|checked every year/gi, today: 0 },
  { name: 'sample wording ("(Sample …", "Sample payment")', pattern: /\(Sample\b|Sample payment/g, today: 0 },
  { name: '"magic link" (no such sign-in)', pattern: /magic link/gi, today: 0 },
];

function counts(): Record<string, number> {
  const texts = shippedFiles().map((rel) => fs.readFileSync(path.join(SRC, rel), 'utf8'));
  return Object.fromEntries(PHRASES.map((p) => [p.name, texts.reduce((n, t) => n + (t.match(p.pattern) ?? []).length, 0)]));
}

describe('content a deployment build shows', () => {
  it('holds each invented-content phrase to its count today, which may only go down', () => {
    expect(counts()).toEqual(Object.fromEntries(PHRASES.map((p) => [p.name, p.today])));
  });
});
