# 09 — Visual parity report

Measured on 22 December 2026, in measure-only mode (`PARITY_MEASURE_ONLY=1`), with the test's own wait and
comparison rules.

- **The two builds.** For every one of the 133 approved design pages in `mobile/e2e/design-pages.json`, the design
  build (sample data, served on 8089) was compared with the real build (API data, served on 8098). The real build ran
  against the disposable audit database, as the role that owns the page.
- **The measure.** A picture's figure is the share of pixels that differ between the two builds. A figure of -1 means
  the real page never finished loading. -2 means the design page never did.
- **Held limits.** `e2e/design-parity-limits.json` holds each page at a limit. That limit is the difference accepted on
  the day the page was approved, so a page can pass the gate while still looking different from its design.
- **The standard.** 2.5%, the figure CLAUDE.md's visual parity gate was restored to.

## By width

| Width | Pictures | Within 2.5% | 2.5–10% | Over 10% | Never filled | Median difference |
|---|---|---|---|---|---|---|
| Desktop 1536 × 1024 | 133 | 72 (54%) | 18 | 39 | 4 | 1.3% |
| Phone 390 × 844 | 133 | 93 (69%) | 11 | 19 | 10 | 0.4% |
| Laptop 1440 × 900 | 133 | 72 (54%) | 16 | 41 | 4 | 1.2% |
| Tablet landscape 1024 × 768 | 133 | 72 (54%) | 20 | 35 | 6 | 1.3% |
| Tablet portrait 768 × 1024 | 133 | 92 (69%) | 18 | 16 | 7 | 0.3% |
| Small phone 360 × 740 | 133 | 94 (70%) | 11 | 18 | 10 | 0.4% |
| Wide desktop 1920 × 1080 | 133 | 75 (56%) | 17 | 37 | 4 | 1% |

In all, 931 pictures: 570 within 2.5% (61%), 316 over it and 45 never filled.

Visual parity is the CLAUDE.md gate for calling a page done. Applying it at 2.5% strictly, **about half the pages fail at desktop
and tablet landscape widths** (54 to 56% pass). Phone and tablet portrait widths come close for more of the pages, because many differences sit in desktop
side panels.

The widths named in the audit instruction were all measured:

- 1440
- 1024
- 390 and 360
- tablet portrait (768 × 1024)
- tablet landscape (1024 × 768)
- wide desktop (1920)

## Against the held limits (gate sizes: desktop 1536 and phone 390)

Of 266 pictures:

- **230** are within their held limits.
- **22** are over them.
- **14** never filled.

Over their held limits:

| Page | Role | Width | Measured | Limit | Cause found |
|---|---|---|---|---|---|
| `/admin/finance/fees` | school | desktop | 16.2% | 0.4% | Date drift: design trial banner and current term (D-36, fixed: 0.3%) |
| `/admin/finance/fees` | school | phone | 1.5% | 0.3% | Date drift (D-36, fixed) |
| `/admin/admissions` | school | desktop | 14.7% | 2.5% | Date drift (D-36, fixed) |
| `/admin/rosters` | school | desktop | 15.4% | 2.5% | Date drift (D-36, fixed) |
| `/admin/school-profile` | school | desktop | 17.9% | 15% | Date drift (D-36, fixed) |
| `/admin/settings` | school | desktop | 14.7% | 13.2% | Date drift (D-36, fixed) |
| `/network/school` | school | desktop | 37.6% | 23.8% | Not investigated; the same page squeezes text at 1024 (D-39) |
| `/learn/live` | school | desktop | 31.2% | 29.9% | Not investigated |
| `/messages` | school | phone | 5.8% | 4.4% | Not investigated |
| `/command/finance/invoices` | Maple | desktop | 2.9% | 2.5% | Not investigated |
| `/command/finance/payouts` | Maple | desktop | 4.3% | 2.5% | Not investigated |
| `/event` | signed out | desktop, phone | 59.8%, 40.1% | 56.3%, 40% | Page drawn twice (D-13) |
| `/verify?id=CERT-7F3K-21` | signed out | desktop, phone | 26.5%, 30.2% | 22%, 27.2% | Page drawn twice (D-13) |
| `/qr-sign-in` | signed out | phone | 17.6% | 17.4% | Page drawn twice (D-13) |
| `/explore` | signed out | desktop | 25.7% | 25.5% | Totals brought forward (D-14) |
| `/welcome` | signed out | desktop | 11.3% | 9.4% | Totals brought forward (D-14) |
| `/claim-child` | signed out | desktop | 12.9% | 12.8% | Within 0.1 point; noise |
| `/digest`, `/pay` | signed out | phone | 45.1%, 42.6% | 44.9%, 42.4% | Within 0.2 point; noise |
| `/@sarah-kimani` | signed out | phone | 12.8% | 8% | Not investigated |

Never filled (45 pictures):

| Page | Width | Which side | Cause |
|---|---|---|---|
| `/classroom/p7-maths-revision-bootcamp`, `/learn/live-room?session=…` | every width | real | The classroom asks the API without the sign-in (D-01, P1) |
| `/learn/assignments/1`, `/2`, `/1/feedback` | 390 and 360 | real | The real build opens ids 1 and 2, which aren't the learner's ("That assignment isn't one of yours"). The seeded assignment is 173, and it fills on a phone. This is a fault in the test, not in the page (D-37). |
| `/counseling/session-s1` | every width | design | Design build shows an empty sample (D-04) |
| `/p/digest/…` (every width), `/pay/…` (390, 360, 768) | as listed | design | Design build shows an empty sample (D-04) |
| `/universities`, `/universities/kampala-lakes-university` | 390, 360, 768, 1024 | design | Design build never settles at phone and tablet widths; not investigated |

## The largest differences

These are a sample of pages that differ from their design by more than 10% at desktop:

- **`/help` (37.1%)**: the real page leaves out the Service status panel and the "Chat with support on WhatsApp"
  button (D-38). I checked this one by eye.
- **`/get-started` (36.7%), `/guardian-consent` (35%) and `/qr-login` (64.8% at 768)**: these are signed-out pages that
  differ at every width.
- **`/learn/library` (33.3%) as school staff**: the shared library draws learner subject cards for staff (see D-42).
- **`/network/school` (37.6%)**: see D-39.

## Navigation and page-quality suites (`test:nav`, `test:visual`)

- `npm run test:nav` on the design build passed 77 tests. 415 were skipped: the parity tests, which need a real build
  and were run separately above.
- `visual.spec.ts` passed on darwin.

## How to rerun

These commands are in `10-retest.md`, with the environment each needs:

- `PARITY_WIDTHS="1440x900,1024x768,768x1024,360x740,1920x1080" PARITY_MEASURE_ONLY=1 npx playwright test e2e/design-parity.spec.ts`
- the same command without `PARITY_WIDTHS`, for the gate sizes
