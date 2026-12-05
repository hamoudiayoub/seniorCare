# ADR-0008 — Sovereign hosting and privacy-by-design (Law 09-08)

- **Status:** Accepted · **Date:** 2026-12-05

## Context
Medication data is **health data**, a sensitive category under Moroccan **Law 09-08** (supervised by the CNDP), which requires a legitimate basis, explicit consent, proportionality, security, and data-subject rights. The CMR is a public institution subject to **Law 05-20** on cybersecurity and DGSSI guidance.

## Decision
- Host all personal data **in Morocco** (CMR datacentre or a sovereign Moroccan cloud); no third-party analytics SDKs on the device.
- **Privacy by design:** data minimisation (no national ID, no diagnosis — only what reminders need), explicit consent at pairing, revocable care links, append-only **audit log** of access to senior data, data **export** and **erasure** endpoints.
- **Security baseline:** OWASP ASVS L2 / MASVS-L1, TLS everywhere, encryption at rest for volumes and backups, secrets in a vault, PII redaction in logs, minimal push payloads (no medication names on the lock screen when privacy mode is on).
- CNDP declaration/authorisation filed by the CMR DPO before the pilot.

## Consequences
- ✅ Regulatory readiness for a public-institution pilot.
- ⚠️ Push still transits FCM/APNs (Google/Apple) — payloads therefore carry only non-sensitive text and identifiers; the app fetches details over our API.
