# 07 — Roadmap

What comes after the MVP, ordered by value for seniors and families, and the technical debt we accept today.

## Phase 1 — Pilot at the CMR reception centre (next 3 months)

| Item | Why |
|---|---|
| CNDP authorisation and DPO sign-off on retention periods | Legal prerequisite for real health data (04-security-privacy) |
| Native builds via EAS (`preview`), 30 families | Validate notification reliability on real phones (the web build cannot ring) |
| Maestro device E2E: notification action → intake → caregiver alert | The most important flow, automated end to end |
| Scheduled purge of expired OTP/pairing challenges and retention jobs | Minimisation, enforced by code |
| Pilot dashboard for the Open Lab: adherence and alert rates, anonymised and aggregated | Measure the success metrics of 01-context §10 |

## Phase 2 — Product (6 months)

| Item | Why |
|---|---|
| **Ramadan mode**: shift doses to suhoor / iftar with a doctor-approved template | Fasting changes every schedule for a month; families do it by hand today |
| **Darija voice**: recorded family messages and a Darija TTS voice | Many seniors understand Darija better than MSA or French (user tests, R2) |
| Pill photos and pharmacy box scan (barcode → catalogue entry) | Fewer mistakes when the caregiver configures a treatment |
| Weekly summary to the family (push + optional WhatsApp via an approved provider) | Engagement without daily checking |
| Connected pill box integration (BLE) | Detects intakes that were never recorded, the limit noted in ADR-0006 |
| Pharmacist / doctor read-only view with the senior's consent | Medication review at renewal time |

## Phase 3 — Scale and institution integration

| Item | Why |
|---|---|
| Sign-in with the **CMR identity provider (OIDC)** for pensioners | One account, trusted identity, no SMS cost |
| Multi-tenant model for other pension funds and mutuals | The same need exists across the Silver Economy |
| Active-active across two Moroccan sites | RTO from 1 h to minutes |
| OpenTelemetry tracing (API → DB → outbox → push) | End-to-end latency of an escalation in one view |

## Technical debt and upgrades (tracked, accepted for now)

| Item | Note |
|---|---|
| Alerts pagination uses a `createdAt` cursor | Move to a keyset on `(created_at, id)` to be exact when two alerts share a timestamp |
| Background silent push to refresh the plan when the app is closed | Today the plan refreshes at app start, every 15 min in the foreground and on `plan.updated` while running |
| ESLint 10 | Blocked until `eslint-plugin-react` and `eslint-plugin-import` (via `eslint-config-expo`) support it |
| TypeScript 7 | Blocked until `typescript-eslint` supports it (peer range `<6.1.0` today); Dependabot ignores the major |
| NestJS 12, Vitest 5, Expo SDK 59 | Planned upgrades, one major at a time with the full CI gate. Dependabot opens the NestJS and Vitest majors as separate PRs; their CI failures list the breaking changes to handle. Expo SDKs move with `npx expo install --fix` |
| Certificate pinning, Play Integrity / App Attest | MASVS-L2 hardening before opening sign-up beyond the pilot |
| Outbox backlog gauge | Alerting covers a stalled dispatcher; a backlog gauge would show slow degradation earlier |
| Contract tests against the SMS and push providers' sandboxes | Provider changes are caught by staging today, not CI |
