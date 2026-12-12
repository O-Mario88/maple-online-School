# Multi-country scale: regional cells, Citus sharding and edge caching (Edwin's spec, 12 Dec 2026)

Maple must stay fast across several countries (their own curricula, currencies and tax laws), for independent
learners and teachers and for isolated partner schools, without giving up PostgreSQL's ACID guarantees for the
accounting ERP. The spec pairs two-tier regional cells and Citus sharding with a three-layer edge cache (Cloudflare,
Bunny Stream, SQLite on the device). The build plan is phase 30 in `docs/school-admin-accounting.md`. What this repo
does today, and where it differs, is in section 6.

## 1. Regional cells (country and data-residency isolation)

Never stretch one PostgreSQL or Citus cluster across continents. Synchronous cross-region writes and two-phase commits
over 150 ms+ links would ruin checkout, payroll and the LMS. Writes stay inside a regional cell. Static content,
curriculum and video reads go to CDN points of presence and to SQLite on the device.

| Cell | Countries | Hosted near | Curricula and statutory engines |
| --- | --- | --- | --- |
| cell-ea-01 | Uganda, Kenya, Rwanda, Tanzania | Nairobi / Kampala edge; Frankfurt or Nairobi database | UNEB (UG), KNEC CBC (KE), REB (RW), NECTA (TZ); URA, KRA, RRA tax tables |
| cell-wa-01 | Nigeria, Ghana, Sierra Leone | Lagos, EU-West fallback | WAEC, NECO, JAMB; FIRS, GRA |
| cell-za-01 | South Africa, Zambia, Malawi, Botswana | Johannesburg / Cape Town | CAPS, ECZ; SARS, ZRA |
| cell-eu-01 | UK, Europe, diaspora learners | Frankfurt / London | GCSE, A-Level, IB; VAT; Stripe and Apple in USD, GBP and EUR |

Each country has one primary cell, for data residency (Uganda DPPA 2019, Kenya DPA, Nigeria NDPA, GDPR) and database
round trips under 30 ms.

**Global edge control plane.** A small, globally replicated routing directory lives in Cloudflare Workers KV, backed by
a master control database. It maps:

- each school's slug to its cell and tenant;
- the SHA-256 of a user's email or phone to their cell and country.

At login, a Worker at the nearest point of presence resolves the cell in under 15 ms. It then mints a signed JWT
carrying `cell`, `tenant_id` and `country`. Every later request goes straight to that cell's API (for example
`api.ea-01.maple.school`) with no further lookup.

## 2. Sharding inside a cell (PostgreSQL 18 + Citus 14.1)

Three classes of table:

1. **Reference tables**, replicated to every worker node: countries, curricula, subjects, grades, the chart of
   accounts, PAYE bands and tax rules. Joins and foreign keys to them stay local to the shard.
2. **School tables**, distributed by `tenant_id` (the school) and co-located: institutions, employees, payroll runs
   and lines, the school's journal entries and lines, its tax obligations and its students. A school's whole LMS,
   payroll, PAYE and NSSF, and audit ledger live on one shard, so every commit stays on that shard with no
   cross-shard two-phase commit.
3. **Marketplace tables**, distributed by `b2c_shard_key` (country plus a hash bucket of the user, such as `UG_042`,
   with buckets 000–063) and co-located: wallets and the marketplace journal. This avoids the hot shard that one
   `b2c_ug` tenant would become.

Supporting rules:

- **Uniqueness:** every distributed table carries its shard key in its primary and unique keys, so Citus enforces
  uniqueness and the double-entry triggers on the shard itself.
- **Noisy neighbours:** a very large school is watched through `citus_stat_tenants` and moved to its own node with
  `citus_isolate_tenant_to_new_shard()`.
- **Backups:** nightly snapshots across all nodes are wrapped in `citus_cluster_changes_block()` /
  `citus_cluster_changes_unblock()`, so the ledgers restore to one consistent point.
- **Connection pooling:** PgCat or PgBouncer runs in transaction mode in front of every node
  (`max_client_conn = 20000`, `default_pool_size = 50`). pgx uses `QueryExecModeSimpleProtocol` or `DescribeExec`,
  because transaction pooling breaks session-level prepared statements.
- **Shard-key enforcement:** every query is scoped by `tenant_id` or `b2c_shard_key`. The key is taken from the
  authenticated JWT, never from a request body. A SQL lint test in CI blocks unscoped queries.

## 3. Edge caching (three layers)

**Layer 1: Cloudflare in front, R2 for storage.** Cloudflare has points of presence in Kampala, Nairobi, Mombasa,
Kigali, Dar es Salaam, Lagos, Accra, Abidjan, Dakar, Johannesburg, Cape Town, Cairo and Lusaka. R2 holds library PDFs,
past papers, images, thumbnails and versioned offline curriculum packs, with no egress fees.

| Route | Cache | Edge TTL | Guard |
| --- | --- | --- | --- |
| Static app files and images | public, max-age=31536000, immutable | 1 year | Public |
| `/v1/catalog/{country}/{curriculum}/*` | public, s-maxage=3600, stale-while-revalidate=86400 | 1 hour, purged by tag | Public, tagged `curr-{country}-v{n}` |
| `/v1/library/docs/{country}/{doc}.pdf` | R2 plus edge cache | 30 days | A Worker checks a short-lived signed URL or JWT entitlement before the cache |
| `/v1/library/offline-packs/{curriculum}/{ver}.sqlite.zst` | public, max-age=604800, immutable | 7 days | Signed URL from the Go API after an entitlement check |
| ERP, wallet, payroll, webhooks, auth | private, no-store, no-cache, must-revalidate | Never cached | A Cloudflare rule never caches financial, tenant or personal data |

Publishing a syllabus change purges only that country's tag.

**Layer 2: video on Bunny Stream.**

- Lessons are transcoded to an HLS ladder: 240p (audio-heavy, 2G), 360p (3G saver), 480p (mobile default) and 720p
  (Wi-Fi and tablet).
- Playback URLs are HMAC-signed with a 2-hour expiry, bound to the learner's IP or country prefix. The Go API issues
  them only while the subscription is active.
- The libraries each country uses most are replicated to the storage zones nearest East and Southern Africa and
  Europe.

**Layer 3: DragonflyDB per cell, and SQLite (SQLCipher) on the device.**

- DragonflyDB holds session revocation lists, live-class presence heartbeats, quiz timers and rate limits. It also
  caches hot tenant configuration and entitlements, with a 60 s TTL cleared on payment or refund.
- On the device, the app downloads the learner's compressed curriculum metadata and study-notes pack. Contents, notes,
  past-paper MCQs and flashcards are then read locally, offline too.
- Quiz results and watch progress wait in an `outbox_events` table and sync to the cell when the connection returns.

## 4. Edge Worker

A Worker in front of `assets.` and `api.maple.school` does three things:

1. Sends ERP, wallet, payroll, webhook, auth and live routes to the user's cell, uncached.
2. Checks the token on paid library files, then serves them from a cache key without the token. Ten thousand learners
   downloading one PDF then cost one R2 read.
3. Edge-caches the public catalogue per country and version.

## 5. Rollout

1. **Up to 50,000 learners, East Africa:**
   - single-node Citus 14.1 on PostgreSQL 18 (cell-ea-01), with the distributed tables already declared;
   - PgBouncer, DragonflyDB, Cloudflare Pro with R2, and Bunny Stream.
2. **50,000 to 500,000:**
   - add 2–4 workers and rebalance online with `citus_rebalance_start()`;
   - move to PgCat when read replicas serve analytics and audit packs.
3. **Several regions:**
   - stamp out cell-wa-01, cell-za-01 and cell-eu-01 with Terraform;
   - consolidate group reporting nightly in a Python ETL reading replicas, never through live cross-region joins.

## 6. Where Maple stands today (checked 12 Dec 2026)

- **Database and keys.** One PostgreSQL database. Keys are bigint identities, not UUIDs. School-owned rows carry
  `school_id`, which is the natural `tenant_id`. Maple's own ledger (`journal_entries` and `journal_lines`, with the
  hash chain) is a single global book.
- **Endpoint caching.** Financial and private endpoints already send no-store through the routers' `noStore`
  middleware. The curriculum catalogue sends `public, max-age=600`, with no version tag yet.
- **Edge, video and on-device storage.** No CDN, video host or device SQLite pack exists yet. Secure offline learning
  is planned separately in `docs/offline-learning.md`.
- **Spec details that need adapting:**
  - The app is Expo, not Next.js, so the static path is Expo web's bundle path, not `/_next/static`.
  - Offline packs follow the Premium-only encrypted offline decision (Dec 2026) unless Edwin changes it. The spec
    ties them to the Library Pass.
  - Moving to UUIDv7 keys would rewrite every table and foreign key. Citus needs the shard key in each distributed
    table's keys, not UUIDs, so bigint keys with `school_id` as the tenant are kept.
  - Each cell would keep its own ledger and hash chain. Group consolidation reads them nightly.
- **Hosting decisions.** Citus, Cloudflare, Bunny, DragonflyDB and PgBouncer are chosen and paid for at deployment.
  Building in development is not permission to deploy.
