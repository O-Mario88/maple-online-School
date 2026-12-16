# Platform Admin sidebar: missing destination register

Status: open register, 15 December 2026.
Source: Edwin's Platform Admin Sidebar Standardisation proposal (section 5).

The Maple Command and Platform Finance sidebar lists 23 destinations that have no
dedicated page yet. Under the proposal none of them is built and no placeholder page
is made. Each one stays out of the production sidebar (status `unavailable` in the
navigation registry) until its page exists, and it must never point at an unrelated
page in the meantime.

When a page ships, set its registry entry to `available`, keep the route below as its
one canonical address, and tick it off here.

## How the old menu handled them

Before the standardisation, the Command and Finance menus sent most of these items to
a page that already belonged to another item, so two items lit up together or the
wrong item was highlighted. The "Old behaviour" column records that, so nobody wires
the item back to the same page by mistake.

## Register

| # | Menu item | Group | Future route | Old behaviour | Where the function lives today |
|---|---|---|---|---|---|
| 1 | User Management | Users & Growth | `/command/growth` | "Users & Growth" opened Executive Overview | Sign-up and user figures on Executive Overview |
| 2 | Engagement | Users & Growth | `/command/engagement` | Opened Executive Overview | Engagement figures on Executive Overview |
| 3 | Retention | Users & Growth | `/command/retention` | Opened Executive Overview | Day-1 Retention card on Executive Overview |
| 4 | Regions | Users & Growth | `/command/regions` | Opened Institutional Onboarding | Regional Growth map on Executive Overview |
| 5 | Schools | Institutions | `/command/schools` | Opened Institutional Onboarding and highlighted Institutions | School pipeline on Institutional Onboarding |
| 6 | Live Classes | Learning & Academic | `/command/classes/live` | "Classes (Live)" opened System Operations | Live class health on System Operations |
| 7 | Marketplace & GMV | Commerce | `/command/commerce` | "Commerce (GMV)" opened Revenue & Escrow | GMV figures on Revenue & Escrow |
| 8 | Finance Overview | Finance | `/command/finance` | "Finance Home" opened Revenue & Escrow | Revenue & Escrow is the nearest page |
| 9 | Auto Accountant | Finance | `/command/finance/automation` | Opened General Ledger | None (General Ledger has no automation section) |
| 10 | Treasury | Finance | `/command/finance/treasury` | Opened Forecasting | Cash forecast on Forecasting |
| 11 | Financial Close & Periods | Finance | `/command/finance/periods` | "Close & Periods" opened General Ledger | Period close section on General Ledger |
| 12 | LiveKit Health | Operations | `/command/ops/livekit` | Opened System Operations | Section of System Operations |
| 13 | Job Queues | Operations | `/command/ops/queues` | "Job Queues (River)" opened System Operations | Section of System Operations |
| 14 | Infrastructure | Operations | `/command/ops/infrastructure` | Opened System Operations | None (System Operations has no infrastructure section) |
| 15 | Alerts & Incidents | Operations | `/command/ops/incidents` | Opened System Operations | Section of System Operations |
| 16 | Flagged Content | Trust & Safety | `/command/trust/flagged` | Opened Trust Hub | Flagged items on Verification Queue |
| 17 | Safeguarding Alerts | Trust & Safety | `/command/trust/safeguarding` | Opened Trust Hub | Queue section on Trust Hub |
| 18 | Appeals | Trust & Safety | `/command/trust/appeals` | Opened Trust Hub | Queue section on Trust Hub |
| 19 | Policy Rules | Trust & Safety | `/command/trust/policies` | No page; showed a "next release" toast | None |
| 20 | Templates | Communications | `/command/communications/templates` | No page; showed a "next release" toast | None |
| 21 | Notification Logs | Communications | `/command/communications/logs` | No page; showed a "next release" toast | None |
| 22 | Platform Reports | (top level) | `/command/reports` | "Reports" opened Executive Overview | Financial Reports covers finance only |
| 23 | Platform Settings | (utility) | `/command/settings` | "Settings" opened Finance Integrations | None |

## Items fixed in place, not missing

These two are existing pages whose menu link needed correcting rather than a new page:

- **Curriculum Review** opens `/command/alignment`. The proposal marks the page itself
  as needing repair, which is separate page work.
- **System Health** opens System Operations. It must show live status from Ops, or
  "unavailable" when there is no telemetry, and never a permanent green "healthy".

## Sections that could become direct links first

Items 11, 12, 13, 15, 16, 17 and 18 already exist as sections of General Ledger, System Operations, Trust Hub or Verification Queue. They are
the cheapest to enable: give each section its own route (or a deep link that the
sidebar can match), then switch the registry entry to `available`. The sidebar's
active state must still light only that item, not the parent page's item as well.
