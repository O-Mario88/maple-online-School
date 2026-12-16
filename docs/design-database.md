# The local design database

A Postgres database on your machine holding all of the designs' sample data, in two forms:

- **Every sample page, exactly as the design build draws it.** All of the sample data (every page,
  every portal) and all 637 images it draws are stored in the `design_pages` and `design_assets`
  tables. The app built for this database (`npm run web:design-db`) bundles no sample data of its
  own: it loads the pages from the database at start-up, so every page has its exact sample look,
  images included, and everything on it comes from the database.
- **Real records** for the pages that already run on the real API: the same schools, people,
  classes, timetable, register, marks, report cards, fees, payments, library, messages, notices and
  School Network schools, in the API's own tables. A real build pointed at this database shows the
  real-data pages on them.

It never reaches a deployment:

- The seeder (`api/cmd/seed-design`) refuses `APP_ENV=production`, any database that isn't on this
  machine, and any database whose name doesn't end in `_design` (it drops and rebuilds that database
  on every run). Its tests cover each refusal.
- The deployed API image builds only `./cmd/maple-api`.
- The API serves the stored sample pages (`/api/v1/design/pages/` and `/api/v1/design/assets/…`) only
  with `DESIGN_PAGES=true`, which it refuses in production and on any database not named `*_design`.
  `npm run db:design` sets it in `.local/design-api.env`.
- Deployed app builds carry no sample data (`npm run check:no-mock` proves it in CI).

## Build it

Needs Postgres running locally and `.local/api.env` (the API's usual settings).

```bash
cd mobile && npm run db:design
```

This exports the sample data to `.local/design-data.json`, rebuilds `maple_design`, and writes
`.local/design-api.env` (your API settings, pointed at `maple_design` on port 8088). Run it again any
time the designs' sample data changes: it always starts from an empty database.

## Run the app on it

```bash
cd api && set -a && . ../.local/design-api.env && set +a && go run ./cmd/maple-api
```

```bash
cd mobile && npm run web:design-db
```

Open <http://localhost:8086> and sign in. The app waits for the sample pages to load from the
design API; if it says they're missing, run `npm run db:design` and restart the API. The five demo accounts keep their demo addresses
(`student@maple.school`, `teacher@`, `parent@`, `institution@`, `admin@`); everyone else the designs
name has an address at `design.maple.test`, which can't receive mail. All share one password, written
with the addresses to `.local/design-accounts.env` (git-ignored). Set `DESIGN_PASSWORD` before
`npm run db:design` to choose it yourself. In the desktop app, the launch configurations
`api-design` and `app-design-db` start the two servers.

## What is filled in

The sample data is written for screens, so a few things are filled in to make it rows:

- Daniel Okello (the learner account) and "Daniel O." (Grace Namukasa's child) are one person.
- Primary 1A, 1B and 1C have no class teacher in the designs; each gets one from its timetable.
- A learner the designs list in two classes is put in the first one named.
- Primary 1A gets one school week of register (everyone present, one late, one absent).
- Lessons and live classes move with today: the earliest is tomorrow, the rest keep their spacing.
- Classes are billed as a whole, as the API does; each learner's payment is recorded as the design
  lists it, so their balances are the designs' arrears.

## Two ways to run the app on it

- `npm run web:design-db` (port 8086): every sample page, drawn from the database's copy. This is
  the one to click through the whole product.
- A real build (`metro-live` launch configuration, with `EXPO_PUBLIC_API_URL=http://localhost:8088`):
  the pages that already run on the real API (library, School Network, classes, assignments, fees,
  messages) on the database's real records, as a deployment shows them; pages without an API yet say
  "Coming soon".


## Phones and emulators on it

The iOS and Android apps reach the same API. In development the app points `localhost` at the computer
running Metro (Expo's host address), so a simulator, an emulator and a phone on the same Wi-Fi all
work with one setting; without Metro an Android emulator uses `10.0.2.2` (see `mobile/src/lib/api/api-url.ts`).

1. Start the design API (`api-design`, port 8088).
2. Start `metro-native-real` (port 8090: the real build on the design API) or `metro-mock` (port 8081:
   the sample build). Run one Metro at a time; two at once, or Metro beside the web preview, can run
   out of memory.
3. Open it in Expo Go: on the iOS simulator `exp://localhost:8090`, on an Android emulator
   `exp://10.0.2.2:8090`, on a phone `exp://<your computer's address>:8090`. Add `/--/admin/finance/fees`
   (or any page) to open a page directly.
4. Sign in with an account from `.local/design-accounts.env`. The sample build switches person from
   the account menu ("Switch your role & school"); `?as=` only works on the web.

## Checking live pages against the samples

`e2e/parity.spec.ts` opens each designed page in the sample build and in a real build on this
database, at desktop and phone size, signed in as the same person, and fails if a heading, tab, button,
link or table column on the sample is missing live. Numbers, dates, picker values and roles are
ignored; names are not. Screenshots of both go to `test-results/parity/`. With the design API running
and a real build served on 8098:

    PARITY_LIVE_URL=http://localhost:8098 npm run test:nav -- e2e/parity.spec.ts

Pages not yet at parity have a limit in `e2e/parity-limits.json` that can only come down.
