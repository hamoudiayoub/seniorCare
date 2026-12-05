# ADR-0004 — DB-backed escalation sweeper and transactional outbox

- **Status:** Accepted · **Date:** 2026-12-05

## Context
Caregivers must be alerted when a dose is late (+30 min) and missed (+2 h), even if the senior's phone is off (FR-40..42). The usual alternative is one delayed job per dose in a queue (BullMQ/Redis). Doses are created, edited, snoozed and confirmed constantly; keeping delayed jobs consistent with the database is error-prone (lost jobs on Redis failover, stale jobs after edits, double sends).

## Decision
- A **sweeper** runs every 30 s in the worker role. In one transaction it selects due doses with `FOR UPDATE SKIP LOCKED LIMIT 500`, applies the pure `nextEscalation` policy from `packages/shared`, updates `escalation_level`/`status`, inserts the **alert** and the **notification outbox** rows.
- A **dispatcher** claims outbox rows (`SKIP LOCKED`), sends pushes, and retries with exponential backoff (dead-letter after 8 attempts).
- Deadlines are *derived from data* (`scheduled_at`, `snoozed_until`, senior settings), so edits and snoozes need no job bookkeeping.

## Consequences
- ✅ Exactly-once state transitions and at-least-once notifications, with no dual-write between DB and queue.
- ✅ Safe with N worker replicas, no leader election.
- ✅ Redis is not on the critical path for alerts.
- ⚠️ Polling adds ≤ 30 s latency (within the 2-min NFR) and steady light DB load — mitigated by a partial index on pending doses.
