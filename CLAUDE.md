# Maple Online School — instructions for Claude Code

These rules apply to every development agent working in this repository: Claude Code, Antigravity and any other.
`AGENTS.md` carries the same policy for agents that read that file.

## Approved mock pages replace the live pages (owner's policy, 9 Dec 2026)

The approved mock pages in `mobile/src/mock` must replace their corresponding existing live frontend pages. The
approved mock implementation is the authoritative visual and structural foundation. Existing live pages are retained
only as references for functional logic during migration. No unauthorized changes to layout, navigation, sidebars,
colors, typography, spacing, images or component structure are permitted. All dynamic sample data must be migrated
into the local development database and retrieved through actual backend APIs. Every page must pass visual parity and
end-to-end functionality testing before being considered complete.

### Permanent design preservation rule (owner's directive, section 33, 9 Dec 2026)

> The latest approved Maple mock design is the authoritative frontend design reference. Backend integration must
> preserve the approved layout, navigation, sidebars, typography, colors, spacing, imagery, component structure and
> responsive behaviour. All dynamic sample data must be replaced with actual database-backed API data. No
> production-facing page may be considered complete until both visual parity and functional correctness have been
> verified. Design modifications require separate approval.

This rule applies to every future developer and development agent working on Maple. Where approval of a design
version cannot be established, keep the existing design and flag the ambiguity; never invent a replacement or revert
to an outdated design. The page-by-page status lives in `docs/design-registry.md`.

### What that means in this codebase

- `mobile/src/mock` holds the sample data. The approved pages are the design components that draw it: for example
  `src/features/command/views/*Views.tsx` and `src/features/command/finance/*Views.tsx` for Maple Command, and the
  learner, teacher, parent and school views under `src/features/`.
- **A live route renders the approved design component itself.** That includes its own frame: sidebars, top bars,
  phone tab bars and menus (such as `CommandDesk`, `FinDesk`, `CommandPhone` and the portal frames).
  - The component gets its data from the Go API through an adapter that maps the API's answer onto the shape the
    design already uses.
  - Its controls call the API.
  - Do not hand-draw a second "live" version of a page, and do not hide, simplify or restyle any part of it.
- **Where the API can't yet supply something the design shows, extend the API.** Never change the design to fit the
  backend.
- **Sample data goes into the local development database.**
  - The seeder is `api/cmd/seed-design`, run by `npm run db:design`. Seed scripts must be repeatable and idempotent.
  - Where the design shows a figure the records alone can't reproduce (history, totals from before the records), store
    the underlying evidence. Failing that, store the figure brought forward (`maple_brought_forward`). Let the Go or
    Python logic compute the result from it.
  - The real app must not read hardcoded sample data.
- **Architecture stays as it is:**
  - Go (`api/`) owns the APIs, authentication, authorization, business logic and transactions.
  - Python (`analytics/`) owns mastery, Skill Tree, engagement, recommendations and growth analytics.
  - The Expo app (`mobile/`) owns the interface on web, iPhone and Android.
  - Reuse working backend services; don't delete them because their old screen is retired.
- **Once a replacement is verified, retire the old screen.** Delete the obsolete live component, its now-unused
  helpers, and any stale route or navigation references. Keep the mock data the design-baseline builds need for visual
  regression testing.
- **A page is done only when both gates pass:**
  1. Visual parity: screenshots of the design build and the real build match at phone, tablet and desktop widths.
  2. Function: every button, form, tab and filter works end to end against the real Go API and the local database,
     with the right permissions.
- **Development only:**
  - Seed and test against local databases. Never put demonstration data in production.
  - Use sandbox payment, email and SMS providers.
  - Replacing routes in development is not permission to deploy.

## Navigation

Before adding, moving, renaming, hiding or regrouping anything in a menu, follow `docs/navigation-standard.md`: one
registry per portal, one owner per page, contexts checked by the Go API, and Edwin's approval for any visible change.

## Working conventions

- Commit messages are plain sentences describing the behaviour, with no `feat:`-style prefix.
- Write the failing test first, then the code. Review your own diff before calling work done.
- Never run Prettier over the codebase. Run `npx tsc --noEmit` and `npx expo lint` in `mobile/` before declaring work
  done, and `go vet`, `gofmt` and the Go tests in `api/`.
- Never commit secrets, `.claude/launch.json`, reference images or the `api/maple-api` binary.
- Students never use AI features. AI is for teachers, admins, counsellors and parents.
- Keep NCDC material separate: never republish NCDC prose or label Maple's own material as NCDC.
