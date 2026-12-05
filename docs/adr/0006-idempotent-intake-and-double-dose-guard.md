# ADR-0006 — Idempotent intake events and server-authoritative double-dose guard

- **Status:** Accepted · **Date:** 2026-12-05

## Context
User-test finding R4: a person with Alzheimer's disease may take the pill without recording it, hear the repeated reminder and take it again. Separately, offline phones replay queued confirmations; flaky networks retry requests. Both must never produce a wrong state.

## Decision
- Every intake/snooze carries a **client-generated UUID** (`clientEventId`). The `doses.client_event_id` unique constraint guarantees **exactly-once effect**; a replay returns the stored result.
- The decision is a **pure policy** (`evaluateIntake` in `packages/shared`) executed **inside the transaction** that holds `SELECT … FOR UPDATE` on the dose row. Outcomes: accept, `DOSE_ALREADY_TAKEN`, `DOSE_NOT_DUE`, `INTAKE_TOO_SOON` (needs `acknowledgeRisk`), `INTAKE_BLOCKED_SAFETY` (cognitive-safety mode).
- The **same policy runs on the device** first (instant feedback offline); the server remains authoritative and reconciles.
- In cognitive-safety mode, **repeat reminders are questions**, not orders (`planReminders`), and suspicious events raise **critical caregiver alerts**.

## Consequences
- ✅ The dangerous path (second intake) always requires either a non-cognitive profile + explicit acknowledgement, or a caregiver.
- ✅ Offline/online paths share one tested implementation.
- ⚠️ A pill taken but never recorded cannot be detected by software alone → mitigated by question-style repeats, escalation to a human, and (roadmap) connected pill boxes.
