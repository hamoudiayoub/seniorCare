# Build progress (resume log)

Working notes so that work can resume after an interruption. Newest state first.

## Status

| Area | State | Verification |
| --- | --- | --- |
| Docs: context, requirements, architecture, ADR 0001–0009 | Done | — |
| `packages/shared` (contracts + domain policies + tzdata guard) | Done | `npm test -w @seniorcare/shared` — 79 tests |
| `apps/api` (NestJS + Drizzle + PGlite) | Done | `npm test -w @seniorcare/api` — 87 unit + e2e tests |
| `apps/mobile` (Expo SDK 58) | Done | `npm test -w @seniorcare/mobile` — 37 tests; verified in Expo web (375×812) |
| Lint (ESLint 9, type-aware for Node workspaces, eslint-config-expo for mobile) | Done | `npm run lint` |
| Infra: Dockerfile (tzdata check at build), compose, Kustomize base + staging/production, Prometheus rules, Grafana, GitHub Actions, CodeQL, Dependabot, EAS profiles | Done | `kubectl kustomize infra/k8s/overlays/<env>`; Expo web export; CI on GitHub |
| Docs 04–07 (security, testing, operations, roadmap), README, k6 load test | Done | Runbook anchors match `infra/observability/prometheus-rules.yaml` |

One command checks everything: `npm run verify` (typecheck + lint + tests).

## Verified by hand in the browser (Expo web)

- Caregiver: OTP sign-in (dev code), seniors list with live badge, dashboard (timeline, 7-day adherence, treatments), alerts feed, account, sign-out.
- Senior: pairing code + consent, Arabic RTL, home with next dose, one-tap "J'AI PRIS" → "أحسنت", double-dose re-tap → calm "already taken" screen **and** a CRITICAL `DOUBLE_DOSE_ATTEMPT` alert for the family (R4).

## Findings worth remembering

- **Morocco returned to GMT on 2026-09-20** (tzdata 2026c). Node 24.11 ships tz 2025b and still applies UTC+1. See ADR-0009: doses are keyed by wall-clock slot, a worker realigns instants after a runtime upgrade, and production refuses to start on stale tzdata. The production image must use a Node release with tz ≥ 2026c.
- ESLint stays on v9: `eslint-plugin-react` and `eslint-plugin-import` (via `eslint-config-expo`) do not support ESLint 10 yet.
- Git Bash on this machine lacks the `Africa/Casablanca` zone; use Node/Luxon for time-zone maths.

## How to run what exists

```powershell
npm install
npm run dev:api          # API on :3000 with embedded PostgreSQL (PGlite) + demo data
npm run dev:mobile       # Expo; press w for the web build, or scan the QR code with a dev build
```

Demo accounts (dev only): caregiver `0600000001` (code returned as `devCode`, 3 codes per 10 min), senior pairing code `246810`.

## Conventions

- Repository: https://github.com/hamoudiayoub/seniorCare (`origin/main`). Push finished milestones; never add a co-author trailer or any Claude attribution. `.claude/` stays local.
- Expo: always read the SDK 58 docs (`apps/mobile/AGENTS.md`) and install native modules with `npx expo install`.
- Files may use CRLF or LF; scripted edits must preserve the existing line endings.
