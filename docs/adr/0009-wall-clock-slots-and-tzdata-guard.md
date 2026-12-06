# ADR-0009 — Wall-clock dose slots and a tz-database guard

- **Status:** Accepted · **Date:** 2026-12-06

## Context
Morocco left permanent UTC+1 and returned to GMT on **2026-09-20** (decree 2.26.530, IANA tzdata **2026c**).
Every reminder in SeniorCare starts from a wall-clock time chosen by the family ("08:00") and the senior's IANA
zone (`Africa/Casablanca`); the UTC instant is derived with the tz database bundled in the runtime.

During development we found that the Node.js 24.11 runtime ships ICU tz **2025b**. It still applies UTC+1, so a
server on that runtime would schedule every reminder, escalation and "late" alert **one hour early**. Browsers
and Windows were already on GMT. The schema was also keyed on the instant (`unique(treatment_id, scheduled_at)`),
so a runtime upgrade would have re-materialised every slot a second time.

## Decision
1. **The wall-clock slot is the identity of a dose**: `unique(treatment_id, local_date, local_time)`
   (migration `0001_wall_clock_slots`, which also removes duplicates). `scheduled_at` is a derived, re-computable
   value. The materialiser's upsert targets the slot.
2. **Realignment job** (`TzRealignService`): on the first worker iteration after a deploy (the only moment the tz
   database can change), upcoming `PENDING` doses get their instant and escalation deadline re-derived from the
   slot. Doses already acted upon are never moved. The job is idempotent.
3. **Startup guard** (`checkTzdata`): known rules (`TZDATA_EXPECTATIONS` in `packages/shared`) are checked at boot.
   In production an outdated runtime **refuses to start**, so the Kubernetes rollout stops on the first pod.
   Elsewhere it only warns. `TZDATA_ENFORCE` overrides the default.
4. **Observability**: the `seniorcare_tzdata_problems` gauge (alert when > 0), and `tzdata: current|outdated` in
   `/health/ready`.
5. Clients display the **server-provided `localTime`** for schedules. Device time zones are only used for
   instants such as "taken at", so an old phone cannot shift the plan.

## Consequences
- ✅ A tz-rule change becomes a routine deploy: bump the runtime image, and workers heal existing data.
- ✅ The "Ramadan time" question disappears for Morocco after 2026 but the mechanism stays valid for any zone.
- ⚠️ Runtime images must track tzdata releases. Dependabot bumps the pinned Node image weekly, and the
  Dockerfile runs the same check at build time, so an outdated runtime cannot even be packaged.
- ⚠️ Local notifications already scheduled on a phone keep their old instant until the next plan sync
  (at most 15 minutes when online, or at app start).
