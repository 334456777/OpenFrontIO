# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run inst             # Install deps (uses npm ci --ignore-scripts — do NOT use npm install)
npm run dev              # Run client + server in dev mode with hot reload
npm run start:client     # Client only
npm run start:server-dev # Server only
npm test                 # Client + node tests (Vitest; the perf project is run separately)
npm run test:changed     # Only tests affected by changes since origin/main
npm run test:coverage    # Tests with coverage
npm run lint             # Oxlint
npm run lint:fix         # Oxlint with auto-fix
npm run format           # Oxfmt
npm run build-prod       # Production build
npm run typecheck        # tsc for the root project and each package
```

Requires Node >=24.15 <25 and npm 12 (`package.json` engines; `.npmrc` sets `engine-strict`).

`.npmrc` also sets `ignore-scripts`, so husky's pre-commit hook (lint-staged: `oxlint --fix`, `oxfmt`) is never installed. Run `npx oxfmt <files>` and `npx oxlint <files>` on what you changed before committing. CI additionally runs `npm run typecheck`, `npm run build-prod`, `npm run format:check`, and checks that `npm run gen-maps` leaves no diff.

**Run a single test file:**

```bash
npx vitest tests/YourTest.test.ts --run
npx vitest NationAllianceBehavior --run # match by name pattern
```

While working, run `npm run test:changed` or the files you touched rather than the full suite: a few long simulation tests take most of its time and only matter when the engine changes. CI runs everything. `test:changed` follows imports, so a change to a file that tests read with `fs` (maps in `tests/testdata/`, `resources/`) can be missed; run those tests by name. A change to `package.json` or the Vitest config runs the whole suite.

## Architecture

OpenFront.io is a real-time multiplayer territorial strategy game. There are four components:

1. **The engine** — Deterministic game simulation, split into npm workspace packages under `packages/` (see below). Pure TypeScript with **no external dependencies** beyond zod. Must stay bit-identical on every client: use the seeded PRNG, and use `packages/engine-lib/src/DetMath.ts` instead of `Math.exp`/`log`/`pow`/`sin`/… or `**` with an exponent other than 2 (Oxlint enforces this). Runs in a Web Worker thread. All `packages/engine`, `packages/engine-api` and `packages/engine-lib` changes **must** include tests.
2. **`src/client/`** — Rendering (custom WebGL2 renderer in `src/client/render/`), UI (Lit web components + Tailwind CSS 4), WebSocket communication.
3. **`src/server/`** — Game coordination, intent relay, WebSocket management (Node.js/Express/ws).
4. **API** — Closed-source Cloudflare Worker handling auth, stats, cosmetics, monetization. Not in this repo.

### Packages

| Package                 | Directory             | Contents                                                                                                                                                     |
| ----------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `@openfront/engine-api` | `packages/engine-api` | The contract with the engine: intent/config schemas, game types and enums, `GameUpdates`, the worker protocol, the `GameMap` interface, read-view interfaces |
| `@openfront/engine-lib` | `packages/engine-lib` | Engine code that also runs outside the engine: the tile grid (`GameMapImpl`), terrain loading, the rules `Config`, `UnitGrid`, PRNG, `DetMath`, formatting   |
| `@openfront/engine`     | `packages/engine`     | The simulation: executions, `*Impl`, pathfinding, snapshots, `GameRunner`, the worker entry                                                                  |
| `@openfront/shared`     | `packages/shared`     | Client/server code that isn't simulation: wire and HTTP schemas, `ZbinWire`, env, asset URLs, map loaders (`GameMapLoader`, `FetchGameMapLoader`)            |
| `@openfront/zbin`       | `packages/zbin`       | Binary wire format for zod schemas                                                                                                                           |

Import them as `@openfront/<pkg>/<path>` (e.g. `@openfront/engine-api/game/GameMap`); paths mirror `packages/<pkg>/src/`. The allowed graph is enforced by `tests/LayerBoundaries.test.ts`:

- `engine-api` imports only zod, `zbin` and `resources/*.json`; `engine-lib` adds `engine-api`; `engine` adds `engine-lib`. None of them may import `shared`, `src/client` or `src/server`, use `Math.random`/`Date.now`/`new Date` or the approximated `Math` functions (`sin`, `pow`, `exp`, `log`, `atan2`…; `engine-lib/DetMath` has exact ones), use host APIs beyond `console`, `performance` and `TextEncoder`/`TextDecoder` (their tsconfigs use `lib: ["ES2022"]` plus `packages/engine-api/globals.d.ts`; only the worker entry and protocol, `src/worker/`, get the WebWorker lib), or fetch anything: the engine's host passes it the map files in `init`.
- `shared` may import `engine-api` and `engine-lib`, never `engine`.
- `src/client` and `src/server` import `engine-api`, `engine-lib` and `shared`; the client loads `engine` only through `packages/engine/src/worker/Worker.worker.ts`, and the server only through `packages/engine/src/WinnerReplay.ts` (the winner-replay subprocess).
- The homepage (`src/client/Main.ts` and its static imports) never statically imports the game client (`ClientGameRunner`, `Transport`, `hud/`, `render/`, `view/`, `controllers/`…): it's a separate chunk, loaded through `GameClientLoader` on join and prefetched once the page is idle. Load it with `import()`, or move what the homepage needs into a small module of its own (e.g. `LobbyEvents.ts`). The same goes for the modals in `LazyModals.ts`: `showPage` and the modal router load them, and code that calls one of them directly loads it first (`whenModalLoaded(tag, open)`, or await `loadModal(tag)`) and imports its class only with `import type`. They load after Main's `userMeResponse` broadcast, so one that listens for it also reads `lastUserMeResponse()` (`UserMeBroadcast.ts`) when it connects.
- Rules that run on both sides (e.g. `Config.maxTroops`) take `PlayerLike`/`UnitLike`/`GameLike` from `engine-api/game/ReadViews.ts` and live in `engine-lib`; both the engine objects and the client views implement.

### Simulation Flow (Intent → Execution)

The game simulation runs **on each client**, not the server. The server only relays intents.

1. Player action → client creates an **Intent** → sent to server
2. Server bundles all intents for the tick into a **Turn** → relays to all clients
3. Client forwards Turn to the Core worker
4. Core creates an **Execution** for each intent
5. Core calls `executeNextTick()` — all executions run and mutate game state
6. Core sends **GameUpdates** back to client → client renders

Intents are Zod-validated schemas defined in `packages/engine-api/src/Schemas.ts`; client↔server
messages and game records are in `packages/shared/src/WireSchemas.ts`.
Every WebSocket frame is a compact binary encoding of those schemas
(`packages/shared/src/ZbinWire.ts`, library docs in `packages/zbin/README.md`). HTTP stays JSON.

### CDN / Static Assets

The game server only serves `index.html` and the WebSocket. All other assets (JS bundle, images, maps, worker) come from a CDN bucket. `CDN_BASE` is an empty string in dev (falls back to same-origin) and a full origin (e.g. `https://cdn.example.com`) in production, or a path prefix (`/openfrontio` in this fork's sub-path deployment). It is a server runtime env var only (`ServerEnv.cdnBase()`, applied per request by `src/server/RenderHtml.ts`); production builds don't bake it in.

## This fork

Unofficial fork of openfrontio/OpenFrontIO, modified for self-hosting at games.yusteven.com/openfrontio (see `MODIFICATIONS.md`).

- Work on branch `self-hosted` and push to remote `fork` (`origin` is upstream). Record every change in `MODIFICATIONS.md` (the AGPL-3.0 §5(a) modification notice).
- License terms public builds must keep (`LICENSE`, additional terms): the "© OpenFront and Contributors" notice stays visible, "OpenFront" is not the primary title (`deploy/self-hosted/brand.mjs` brands public builds), and `proprietary/` assets are not shipped (`deploy/self-hosted/make-assets.mjs` provides stand-ins).
- Sub-path builds: `OPENFRONT_BASE_PATH=/openfrontio/` sets Vite's `base`, and `src/client/BasePath.ts` prefixes history URLs and same-origin server bases. New client code that builds a root-relative URL should use `withBasePath()`; code that parses `location.pathname` should use `stripBasePath()`. Both are no-ops with the default base `/`.
- Self-hosted servers run `GAME_ENV=dev`: prod mode needs OpenFront's closed-source API (accounts, store, ranked, server list), which this fork does not have.
- Deploy with `deploy/self-hosted/` (see its README). `deploy.sh` refuses a commit that is not the tip of `fork/self-hosted`, because the site's footer links that commit as its source.

## Key Files

| File                                   | Purpose                                    |
| -------------------------------------- | ------------------------------------------ |
| `packages/engine-api/src/Schemas.ts`   | Intent and game config types (Zod schemas) |
| `packages/shared/src/WireSchemas.ts`   | Client/server message types (Zod schemas)  |
| `packages/engine/src/GameRunner.ts`    | Simulation orchestrator                    |
| `packages/engine/src/game/GameImpl.ts` | Game state implementation                  |
| `src/server/GameServer.ts`             | Main WebSocket server, game loop           |
| `src/server/Master.ts`                 | Lobby and game registry                    |
| `tests/util/Setup.ts`                  | Test helper — creates test games           |
| `tests/LayerBoundaries.test.ts`        | Enforces the package import rules          |
| `docs/Architecture.md`                 | Architecture overview                      |
| `packages/zbin/README.md`              | Binary wire format for zod schemas         |
| `docs/Auth.md`                         | JWT/auth flow                              |
| `docs/API.md`                          | Public API endpoints                       |
| `vite.config.ts`                       | Build config, CDN handling                 |

## UI Text / i18n

All user-visible text must go through `translateText()` and have a corresponding entry added to `resources/lang/en.json`. Translations are managed via Crowdin. DO NOT modify any other translation files.

Fork exception: this fork maintains `resources/lang/zh-CN.json` itself (completed translations; zh-CN is the default language). When you add a key to `en.json`, add its Simplified Chinese translation to `zh-CN.json` as well. Still don't touch the other language files.

## Testing Patterns

Tests use a `setup()` helper from `tests/util/Setup.ts` that creates a full game instance with map data from `tests/testdata/maps/`. Write tests that exercise the core simulation directly — not mocks.

Only `tests/client/**` runs under jsdom; everything else runs in the `node` environment. A test outside `tests/client` that needs `document`/`window` starts with `// @vitest-environment jsdom`.

## Tech Stack

- **Bundler:** Vite + TypeScript 7
- **Rendering:** Custom WebGL2 renderer (`src/client/render/`)
- **UI Components:** Lit (LitElement) + Tailwind CSS 4
- **Audio:** Howler.js
- **Schemas/Validation:** Zod
- **Testing:** Vitest
- **Server:** Node.js, Express, ws (WebSocket)
