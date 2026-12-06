# SeniorCare

**Medication adherence for Moroccan retirees and the families who look after them.**
A mobile app with two spaces, one for the senior and one for the caregiver, built for the
Caisse Marocaine des Retraites (CMR) Open Lab, *Silver Economy 2026*.

Seniors want to age at home. At home, the silent risk is the medicine: doses forgotten, taken late or, for
people with cognitive decline, **taken twice**. Families living in another city have no visibility.
Mainstream reminder apps assume a young, digitally fluent user, which excludes the people who need help most.

| Senior space (blue) | Caregiver space (green) |
|---|---|
| One big button: **Alert → Validation → Progress**, never more than two levels deep | Configures treatments remotely: no free-text entry for the senior |
| Loud, voiced, repeated reminders in **French or Arabic** (RTL), even offline | Live dashboard: today's timeline, 7-day adherence, open alerts |
| Soothing spoken intro before each reminder (Basmala or an invocation) | Escalation when a dose is late or missed, push in real time |
| **Double-dose guard**: "already taken" lock and immediate family alert | Privacy mode, data export, consent and access revocation |

## From user research to features

Every feature traces back to the field study and the June 2026 user tests at the CMR reception centre
([01-context-and-needs](docs/01-context-and-needs.md)). The four mandatory findings:

| Finding | What the product does | Where |
|---|---|---|
| **R1** Reminders startle seniors | Configurable spoken intro (none / Basmala / invocation) before the reminder; family-recorded messages are on the roadmap | `apps/mobile/src/lib/voice.ts`, `apps/mobile/src/lib/reminders` |
| **R2** "Tell me, don't show me" | Text-to-speech naming the medicine and the dose, in the senior's language | `apps/mobile/src/lib/voice.ts` (expo-speech) |
| **R3** One reminder is not enough | Repeats at a configurable interval, then **escalates to the caregiver** (late → missed) | `packages/shared/src/domain/reminders.ts`, `escalation.ts`, escalation worker |
| **R4** Alzheimer double intake | Server-authoritative guard (`evaluateIntake`), same policy offline on the phone, question-style repeats, CRITICAL family alert | [ADR-0006](docs/adr/0006-idempotent-intake-and-double-dose-guard.md) |

## Architecture

```mermaid
flowchart LR
  subgraph Phones
    S["Senior app<br/>local reminders · offline plan · intake outbox"]
    C["Caregiver app<br/>dashboard · alerts · treatments"]
  end
  subgraph Cluster["Kubernetes (Moroccan data centre)"]
    API["API pods<br/>NestJS · REST /v1 · Socket.IO"]
    W["Worker pods<br/>materialiser · tz realign · escalation sweeper · outbox"]
  end
  PG[("PostgreSQL 17")]
  R[("Redis<br/>Socket.IO fan-out")]
  PUSH["Expo push<br/>APNs / FCM"]
  SMS["SMS provider<br/>OTP"]

  S -- "intakes (idempotent)" --> API
  C -- "REST + live events" --> API
  API --> PG
  W --> PG
  API <--> R
  W --> R
  W -- "late / missed / double dose" --> PUSH --> C
  API --> SMS
```

The key decisions, each recorded as an [ADR](docs/adr/README.md):

- **Local-first reminders.** The senior's phone schedules its own notifications from a cached plan, so a
  reminder rings without network or server (ADR-0002).
- **One policy, two runtimes.** Intake rules live in `packages/shared` as pure functions. The server applies
  them under a row lock; the phone applies the same code when offline (ADR-0001, ADR-0006).
- **Exactly-once escalation without a queue.** Deadlines are stored on the dose and swept with
  `FOR UPDATE SKIP LOCKED`; notifications leave through a transactional outbox (ADR-0004).
- **Password-less.** Phone OTP for caregivers; seniors pair a device with a one-time code and give consent
  on screen (ADR-0005).
- **Sovereign and private by design** under Law 09-08: hosted in Morocco, minimised push content, export and
  erasure endpoints (ADR-0008).
- **Time-zone safe.** Morocco returned to GMT on 20 September 2026. Doses are keyed by wall-clock slot, a
  worker realigns instants after a tz-database upgrade, and production refuses to start on stale tzdata
  (ADR-0009).

## Tech stack

| Layer | Choice |
|---|---|
| Mobile | Expo SDK 58, React Native 0.88, expo-router, TanStack Query, Zustand, i18next (FR/AR + RTL), expo-notifications, expo-speech, expo-secure-store |
| API | NestJS 12 (modular monolith), Drizzle ORM, PostgreSQL 17, Socket.IO + Redis adapter, zod contracts → OpenAPI 3.1, pino, prom-client |
| Shared | TypeScript domain package: zod schemas, intake and escalation policies, schedule expansion (Luxon) |
| Quality | Vitest, Jest (jest-expo), supertest, PGlite (PostgreSQL in WASM), ESLint type-aware, TypeScript strict |
| Platform | Docker (non-root, tini), Kustomize, Argo CD, External Secrets + Vault, Prometheus, Grafana, GitHub Actions, CodeQL, Trivy, Dependabot, EAS |

## Quick start

Requirements: Node.js 22.12+ and npm 10+, with a time-zone database of **2026c or later** (Node 24.23+, the
version of the container image; check with `node -p process.versions.tz`). On an older runtime the API
starts with an `OutdatedTzdata` warning and Moroccan doses are one hour off (ADR-0009). No Docker needed:
in development the API embeds PostgreSQL (PGlite) and seeds demo data.

```powershell
npm install
```

```powershell
Copy-Item apps/api/.env.example apps/api/.env
```

```powershell
npm run dev:api
```

```powershell
npm run dev:mobile
```

Press `w` in the Expo terminal for the web build, or open the project in a development build on a phone.
The API listens on `http://localhost:3000` and serves its OpenAPI documentation at `/docs` (not in production).

Demo accounts (development only, created by the seed):

- **Caregiver:** phone `0600000001`. The OTP is returned in the response as `devCode` because
  `OTP_DEV_ECHO=true`.
- **Senior:** pairing code `246810` on the senior pairing screen.

To run the production-like stack (PostgreSQL, Redis, migrations, API and worker as separate processes):

```powershell
docker compose up --build
```

## Quality gates

```powershell
npm run verify
```

`verify` runs typecheck, lint and every test suite in the three workspaces. CI adds a migration drift
check, migrations on a real PostgreSQL 17, manifest validation, the Expo bundle, the container build with
its tzdata check, a Trivy scan and CodeQL.

| Suite | Tests | Coverage |
|---|---|---|
| `packages/shared`: domain policies and contracts | 79 | 99.7 % lines |
| `apps/api`: unit and end-to-end over HTTP with a real SQL engine | 87 | 87 % lines |
| `apps/mobile`: API client, offline outbox, local decisions, reminders, i18n parity | 37 | — |

See the [testing strategy](docs/05-testing-strategy.md) for what each layer proves.

## Repository layout

```
SeniorCare/
├── apps/
│   ├── api/              NestJS API and workers, Drizzle schema and migrations, Dockerfile
│   └── mobile/           Expo app: senior and caregiver spaces
├── packages/
│   └── shared/           zod contracts, domain policies, schedule and adherence maths
├── infra/
│   ├── k8s/              Kustomize base + staging and production overlays
│   ├── observability/    Prometheus alert rules, Grafana dashboard
│   └── load/             k6 load test of the 08:00 reminder peak
├── docs/                 Context, requirements, architecture, ADRs, security, testing, operations, roadmap
├── .github/              CI, CodeQL, Dependabot
└── docker-compose.yml    Production-like local stack
```

## Documentation

| | |
|---|---|
| [01 — Context & needs](docs/01-context-and-needs.md) | CMR, field research, personas, user-test findings, success metrics |
| [02 — Requirements](docs/02-requirements.md) | Functional requirements, acceptance criteria, NFRs, capacity |
| [03 — Architecture](docs/03-architecture.md) | C4 views, runtime flows, data model, API surface, deployment |
| [04 — Security & privacy](docs/04-security-privacy.md) | STRIDE threat model, Law 09-08, data-subject rights |
| [05 — Testing strategy](docs/05-testing-strategy.md) | Test pyramid, techniques, CI gates |
| [06 — Operations](docs/06-operations.md) | SLOs, release and rollback, DR, runbooks |
| [07 — Roadmap](docs/07-roadmap.md) | Pilot, Ramadan mode, Darija voice, CMR SSO, accepted debt |
| [ADRs](docs/adr/README.md) | Nine architecture decision records |

## Context

Academic project (PFA) at INPT, A.S.E.D.S track, carried out with the CMR Open Lab. The product follows the
Design Thinking phases of the report: empathy, definition, ideation, prototype and user tests, then this
production build.
