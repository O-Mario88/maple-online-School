/**
 * Sample-vs-live parity: each designed page must be an exact replica of its sample page when the
 * real app runs on the design database. For every page it opens the sample build (sample data, the
 * role from ?as=) and the real build signed in as the same person, then lists what a visitor can see
 * and use: headings, tabs, buttons, links and table columns. Everything the sample shows must be on
 * the live page too. Numbers are ignored (the live page counts its own records), names are not.
 *
 * It needs the real build and the design API running, so it skips unless PARITY_LIVE_URL is set:
 *   npm run db:design, then the design API (port 8088) and a real build served on 8098, then
 *   PARITY_LIVE_URL=http://localhost:8098 npx playwright test e2e/parity.spec.ts
 * Both screenshots and the missing labels go to test-results/parity/. Pages not yet at parity carry
 * a limit in e2e/parity-limits.json that can only come down; PARITY_RECORD=1 writes today's counts.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { expect, type Page, test } from "@playwright/test";

const LIVE = process.env.PARITY_LIVE_URL;
const SAMPLE =
  process.env.PARITY_SAMPLE_URL ??
  `http://localhost:${process.env.NAV_TEST_PORT ?? 8089}`;
const API = process.env.PARITY_API_URL ?? "http://localhost:8088";
const OUT = path.join(__dirname, "..", "test-results", "parity");
const LIMITS: Record<string, number> = JSON.parse(
  readFileSync(path.join(__dirname, "parity-limits.json"), "utf8"),
);
const recorded: Record<string, { missing: number; labels: string[] }> = {};

/**
 * The sample page and the design account that sees it live (keys in .local/design-accounts.env).
 * A page whose buttons depend on the time (join now, remind me, ended) names the sample's clock:
 * the live page is read at that time today in Kampala, where the design database put the sample's day.
 */
const PAGES: readonly { path: string; as: string; account: string; clock?: string }[] = [
  { path: "/admin/finance/fees", as: "school", account: "INSTITUTION" },
  { path: "/learn/live", as: "learner", account: "STUDENT", clock: "09:20" },
  { path: "/network", as: "learner", account: "STUDENT" },
  { path: "/network/learning", as: "learner", account: "STUDENT" },
  { path: "/network/teaching", as: "teacher", account: "TEACHER" },
  { path: "/network/school", as: "school", account: "INSTITUTION" },
  { path: "/network/schools/riverside", as: "learner", account: "STUDENT" },
  { path: "/network/questions/1", as: "teacher", account: "TEACHER" },
];

/** Today at this Kampala clock time ("09:20"). */
function kampalaToday(clock: string): Date {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala" }).format(new Date());
  return new Date(`${day}T${clock}:00+03:00`);
}

/** The design accounts' sign-ins, from the git-ignored file `npm run db:design` writes. */
function accounts(): Record<string, string> {
  const file = path.join(
    __dirname,
    "..",
    "..",
    ".local",
    "design-accounts.env",
  );
  return Object.fromEntries(
    readFileSync(file, "utf8")
      .split("\n")
      .map((line) => /^([A-Z_]+)=(.*)$/.exec(line.trim()))
      .filter((m): m is RegExpExecArray => m !== null)
      .map((m) => [m[1], m[2].replace(/^['"]|['"]$/g, "")]),
  );
}

/** The design API allows 10 sign-ins a minute; a run of every page needs more, so it waits its turn. */
const SIGN_IN_WAIT_MS = 61_000;
const SIGN_IN_TRIES = 3;

async function refreshToken(account: string): Promise<string> {
  const a = accounts();
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${API}/api/v1/auth/token/`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: a[`DESIGN_${account}_EMAIL`],
        password: a.DESIGN_PASSWORD,
      }),
    });
    if (res.status === 429 && attempt < SIGN_IN_TRIES) {
      await new Promise((r) => setTimeout(r, SIGN_IN_WAIT_MS));
      continue;
    }
    if (!res.ok)
      throw new Error(
        `The design API refused ${account}'s sign-in (${res.status}). Is it running on ${API}?`,
      );
    return ((await res.json()) as { refresh: string }).refresh;
  }
}

/** Waits until the page has drawn its content and stopped loading. */
async function settle(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => document.body.innerText.length), {
      timeout: 120_000,
    })
    .toBeGreaterThan(200);
  await page.waitForLoadState("networkidle");
  await expect(
    page.getByText(/^(Bundling|Loading)/).filter({ visible: true }),
  ).toHaveCount(0);
}

/** What a visitor can see and use, without the numbers: headings, tabs, buttons, links, columns. */
function labels(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const SELECTOR =
      'h1,h2,h3,h4,h5,h6,[role="heading"],[role="tab"],button,[role="button"],a[href],[role="link"],th,[role="columnheader"]';
    const name = (el: Element) =>
      (
        el.getAttribute("aria-label") ||
        (el as HTMLElement).innerText ||
        ""
      ).trim();
    const clean = (s: string) =>
      s
        .replace(/UGX|KES|USD/g, "")
        // Dates differ by design (the sample is fixed in time, the live page is today), so day and month names go too.
        .replace(
          /\b(mon|tue|wed|thu|fri|sat|sun)(day|sday|nesday|rsday|urday)?\b/gi,
          "",
        )
        .replace(
          /\b(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\b/gi,
          "",
        )
        // A count's noun is singular or plural by its number ("1 post", "2.4k posts"), and "2.4k" is a number too.
        .replace(/([0-9][0-9,.:%]*(k\b)?)\s+([a-z]+?)s?\b/gi, "$3")
        .replace(/[0-9][0-9,.:%]*(k\b)?/gi, "")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
    const out = new Set<string>();
    for (const el of document.querySelectorAll(SELECTOR)) {
      if (!(el as HTMLElement).checkVisibility()) continue;
      const label = clean(name(el).split("\n")[0])
        // A picker's value and a person's role are records, not design: keep the picker's name, the person's name.
        .replace(/^([^:]+): .*tap to change$/, "$1: tap to change")
        .replace(/^([^,]+), [^,]+\. switch mode$/, "$1. switch mode");
      if (label.length >= 3) out.add(label);
    }
    return [...out].sort();
  });
}

/** The desktop the designs were drawn at, and a phone: the iOS and Android apps draw the phone layouts. */
const SIZES = [
  { name: "desktop", viewport: { width: 1536, height: 1024 } },
  { name: "phone", viewport: { width: 390, height: 844 } },
] as const;

for (const size of SIZES)
  test.describe(`sample and live pages are replicas (${size.name})`, () => {
    test.skip(
      !LIVE,
      "Set PARITY_LIVE_URL to a real build on the design database (see the header).",
    );
    test.use({
      viewport: size.viewport,
      ...(size.name === "phone" ? { isMobile: true, hasTouch: true } : {}),
    });
    mkdirSync(OUT, { recursive: true });

    for (const p of PAGES) {
      test(`${p.path} as ${p.account.toLowerCase()}`, async ({ page }) => {
        const key = size.name === "phone" ? `${p.path} (phone)` : p.path;
        const slug = `${p.path.replace(/\W+/g, "-").replace(/^-|-$/g, "")}-${size.name}`;

        await page.goto(`${SAMPLE}${p.path}?as=${p.as}`);
        await settle(page);
        const sample = await labels(page);
        await page.screenshot({
          path: path.join(OUT, `${slug}-sample.png`),
          fullPage: true,
        });

        const token = await refreshToken(p.account);
        // Let the signed-out app finish starting first, or it can clear the session as it boots.
        await page.goto(`${LIVE}/sign-in`);
        await settle(page);
        await page.evaluate(
          (t) => sessionStorage.setItem("maple.refresh", t),
          token,
        );
        if (p.clock) await page.clock.setFixedTime(kampalaToday(p.clock));
        await page.goto(`${LIVE}${p.path}`);
        await settle(page);
        const live = new Set(await labels(page));
        await page.screenshot({
          path: path.join(OUT, `${slug}-live.png`),
          fullPage: true,
        });

        const missing = sample.filter((l) => !live.has(l));
        recorded[key] = { missing: missing.length, labels: missing };
        expect(
          missing.length,
          `On the sample page but missing live: ${missing.join(" | ")}`,
        ).toBeLessThanOrEqual(LIMITS[key] ?? 0);
      });
    }

    test.afterAll(() => {
      writeFileSync(
        path.join(OUT, `report-${size.name}.json`),
        `${JSON.stringify(recorded, null, 2)}\n`,
      );
      if (process.env.PARITY_RECORD)
        writeFileSync(
          path.join(OUT, `parity-counts-${size.name}.json`),
          `${JSON.stringify(Object.fromEntries(Object.entries(recorded).map(([k, v]) => [k, v.missing])), null, 2)}\n`,
        );
    });
  });
