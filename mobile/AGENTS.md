This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

**Design preservation (owner's permanent rule):** the latest approved Maple mock design is the authoritative frontend design reference. Backend integration must preserve the approved layout, navigation, sidebars, typography, colors, spacing, imagery, component structure and responsive behaviour. All dynamic sample data must be replaced with actual database-backed API data. No production-facing page may be considered complete until both visual parity and functional correctness have been verified. Design modifications require separate approval. See the repository root `CLAUDE.md` / `AGENTS.md` and `docs/design-registry.md`.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Approved mock pages replace the live pages

The approved mock pages in `mobile/src/mock` must replace their corresponding existing live frontend pages. The approved mock implementation is the authoritative visual and structural foundation. Existing live pages are retained only as references for functional logic during migration. No unauthorized changes to layout, navigation, sidebars, colors, typography, spacing, images or component structure are permitted. All dynamic sample data must be migrated into the local development database and retrieved through actual backend APIs. Every page must pass visual parity and end-to-end functionality testing before being considered complete.

See `../CLAUDE.md` (or `../AGENTS.md`) for how this applies in the codebase: a live route renders the design component itself, frame included, fed by an adapter over the Go API.
