# 05 — Testing Strategy

The riskiest behaviours of SeniorCare are not screens; they are **decisions**: whether a second intake is
allowed, when a family is alerted, which instant "08:00" means. Those decisions live in pure functions in
`packages/shared`, so they are tested exhaustively once and reused unchanged by the server and the phone.

## 1. The pyramid as built

| Layer | Tooling | What it proves | Count* |
|---|---|---|---|
| Domain policies | Vitest | Intake decisions (double dose, too soon, not due, replay), escalation ladder, reminder planning (repeats, grouping, iOS 64-notification cap), schedule expansion across DST/zone changes, adherence maths, tzdata expectations | 79 tests, **99.7 % lines** |
| Contracts | Vitest + zod | Request validation, defaults, error messages | (in the 79) |
| API e2e | Vitest + supertest + Nest testing module + PGlite (real PostgreSQL engine in WASM) | Every endpoint through HTTP: auth flows, refresh rotation and reuse detection, authorisation (no IDOR), idempotent intake and offline sync, escalation sweeps, outbox retries, Socket.IO events, OpenAPI document, tz realignment and slot uniqueness | 87 tests, **87 % lines** |
| Mobile units | Jest (jest-expo) | API client (single-flight refresh, 401 retry, problem+json), durable outbox (offline, rejection, batching, restart), local decision = server decision, reminder notification content, FR/AR key and placeholder parity, formatting in the senior's zone | 37 tests |
| Static | TypeScript strict, ESLint (type-aware rules: floating promises, unsafe `any`), React Compiler lint rules | Whole classes of bugs never reach tests | — |
| PostgreSQL smoke | GitHub Actions service container | Migrations apply (twice) on PostgreSQL 17, seed runs, API signs a user in | CI job |
| Load | k6 (`infra/load/k6-reminder-peak.js`) | 08:00 peak: dashboard reads and offline-sync replays against SLO thresholds | On demand, staging |

\* At the time of writing; CI prints the current numbers.

## 2. Techniques that make the tests trustworthy

- **Injected clock.** `FixedClock` drives the API, the JWT `iat`/`exp` checks and the workers. Tests travel in
  time (`travel(t, '2026-06-15T09:31:00Z', …)`) instead of sleeping, so escalation after 30 min and "missed"
  after 2 h are tested in milliseconds and deterministically.
- **Real SQL engine, no mocks.** PGlite runs the same migrations as production; row locks, unique
  constraints and `ON CONFLICT` behave as in PostgreSQL 17. CI additionally runs the migrations on a real server.
- **One policy, two runtimes.** The phone's offline decision (`decideLocally`) and the server's decision
  call the same `evaluateIntake`; the mobile tests assert the phone's answers for the critical cases.
- **Time-zone independence.** Fixtures use June 2026 (identical on every tz database) and assert explicit
  zones; the tzdata guard has its own tests with injected expectations (ADR-0009).
- **Contract tests by construction.** The OpenAPI document is generated from the zod schemas and tested;
  the mobile app imports the same types.

## 3. Quality gates (CI)

A pull request merges only when all of these pass:

1. `npm run typecheck` and `npm run lint` across the three workspaces.
2. All unit and e2e tests, with coverage reports uploaded.
3. Migration drift check: `drizzle-kit generate` produces nothing (the schema and migrations agree).
4. Migrations + smoke test on PostgreSQL 17.
5. Kubernetes manifests render and validate (kubeconform); alert rules pass `promtool check rules`.
6. The Expo web bundle builds.
7. The container image builds (including the tzdata check) and has no fixable critical vulnerability (Trivy).
8. CodeQL `security-extended` reports no new alert.

NFR-31 asks for ≥ 80 % line coverage on domain logic: the shared package is at 99.7 %.

## 4. Manual and human testing

| Activity | When | Who |
|---|---|---|
| Exploratory session on the Expo web build (375×812, FR and AR) | Every feature | Developer |
| Device tests on an entry-level Android (2 GB RAM) and an iPhone: notifications locked/unlocked, actions, offline, reboot | Every release candidate | QA |
| Accessibility: TalkBack/VoiceOver labels, 200 % font scale, contrast 7:1 | Every release candidate | QA + accessibility checklist (NFR-10…16) |
| **Usability tests with seniors** at the CMR reception centre (protocol of June 2026) | Each pilot phase | Open Lab team |

Already caught this way during development: a home screen that never re-rendered when a dose became due
(fixed with a ticking clock), a consent switch too small for elderly fingers (whole row made tappable), and
the "Marquer pris" button offered for future doses.

## 5. Gaps and next steps

- Device E2E with **Maestro** (notification action → intake → caregiver alert), run on a device farm.
- Contract tests of the SMS provider and Expo push API against their sandboxes.
- Mutation testing (Stryker) on `packages/shared` to measure the strength of the policy tests.
- Chaos test of the worker (kill pods during a sweep) to demonstrate SKIP LOCKED exactly-once escalation.
