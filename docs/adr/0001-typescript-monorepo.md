# ADR-0001 — TypeScript monorepo with a shared contracts & domain package

- **Status:** Accepted · **Date:** 2026-12-05 · **Deciders:** Tech lead, Open Lab PO

## Context
The product has a mobile app (two spaces) and a backend owned by a small team (3–5 engineers). The riskiest rules — schedule expansion across time zones, the double-dose policy, reminder planning, adherence maths — must behave **identically** on the phone (offline) and on the server (authoritative). The prototype was Android-only; iOS is required next.

## Decision
- One **npm-workspaces monorepo**: `apps/api`, `apps/mobile`, `packages/shared`.
- **TypeScript (strict)** everywhere. React Native via **Expo** for Android + iOS from one codebase.
- `packages/shared` holds **zod schemas** (API contracts validated at runtime on both ends) and **pure domain functions** with no I/O, unit-tested in isolation.

## Consequences
- ✅ A contract change breaks the build of both consumers at once — no silent drift.
- ✅ The double-dose and reminder policies are written and tested once.
- ✅ One language for hiring, reviews and tooling.
- ⚠️ Node/TS on the backend instead of the Java stack common in Moroccan public IT: mitigated by NestJS's Spring-like modular/DI architecture, OpenAPI, and container-based delivery that the CMR platform team can operate like any other service.
- ⚠️ Shared code must stay runtime-agnostic (no Node APIs) — enforced by its tsconfig `lib`.

## Alternatives considered
- **Flutter + Spring Boot:** strong, but two languages and duplicated domain rules.
- **Native Kotlin/Swift:** best platform fidelity, double the mobile cost for a pilot.
