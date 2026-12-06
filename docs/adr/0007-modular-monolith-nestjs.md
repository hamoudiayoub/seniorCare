# ADR-0007 — Modular monolith on NestJS 11

- **Status:** Accepted · **Date:** 2026-12-05

## Context
Expected load is modest (≈ 500 req/s at design peak) and the team is small. Microservices would add network failure modes, distributed transactions (intake + alert + outbox must be atomic) and operational cost without benefit at this stage.

## Decision
- One deployable (`apps/api`) structured as **NestJS modules with explicit boundaries** (auth, seniors, treatments, doses, adherence, alerts, notifications, realtime, audit). Modules communicate through exported services, never by reaching into another module's tables.
- The same image runs in two **roles**: `api` (HTTP + WebSocket) and `worker` (materialiser, escalation sweeper, outbox dispatcher), scaled independently.
- Pinned to the **NestJS 11** line (CommonJS, mature ecosystem). Migration to NestJS 12 (ESM-only) is tracked in the roadmap.

## Consequences
- ✅ ACID transactions across intake, alert and outbox.
- ✅ Simple deploys, one pipeline; modules can be extracted later (notifications is the first candidate) if scale or team topology requires it.
- ⚠️ Discipline required to keep module boundaries — enforced by code review and lint rules on imports.

## Update — 2026-12-06: NestJS 12
The decision is unchanged; the framework line moved to **NestJS 12**. Its packages are ESM-only, and the API stays
CommonJS: Node ≥ 22.12 loads them through `require(esm)`, so no change to our module format was needed.
One pitfall found during the upgrade: `@nestjs/core` loads `@nestjs/websockets` and the platform adapters
optionally, from its own location. If npm nests them under `apps/api/node_modules` while core is hoisted to the root,
Nest starts without Socket.IO and reports nothing. All `@nestjs/*` runtime packages must be hoisted together; the
Socket.IO e2e tests fail if they are not.
