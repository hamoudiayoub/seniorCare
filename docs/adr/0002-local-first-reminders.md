# ADR-0002 — Local-first reminders scheduled on the senior's device

- **Status:** Accepted · **Date:** 2026-12-05

## Context
NFR-01 requires ≥ 99 % of reminders within 60 s **even without network**. Seniors often have intermittent mobile data, airplane mode, or exhausted data plans. Remote push depends on FCM/APNs delivery (best effort, delayed by Doze/battery optimisation), and would concentrate ~30 % of the daily load in two 15-minute peaks on our servers.

## Decision
- The server is the **source of truth for the plan** (treatments + materialised doses); the device **schedules local notifications** for the upcoming doses using the OS scheduler.
- The plan is refreshed on app start, on foreground, after every intake, on a silent "plan-updated" push, and by a periodic background task.
- Reminder planning is a pure function in `packages/shared` (`planReminders`) producing, for each pending dose, the initial reminder + bounded repeats (R3), question-style wording in cognitive-safety mode (R4), and respecting the **iOS cap of 64 pending local notifications** (we keep ≤ 60, earliest first).
- Escalation to caregivers is **not** device-dependent (see ADR-0004).

## Consequences
- ✅ Punctual, offline-proof reminders; zero server cost at peak for reminders.
- ✅ Repeats stop instantly on confirmation (local cancellation), even offline.
- ⚠️ A device that stays offline longer than the planned window (≈ 2–4 days) stops receiving new reminders → the plan window is maximised under the cap and the caregiver is alerted by server-side escalation anyway.
- ⚠️ OEM battery killers (some Android brands) can delay alarms → onboarding checklist asks to exempt the app from battery optimisation; telemetry measures actual firing delay.
