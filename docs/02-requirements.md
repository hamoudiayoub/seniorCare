# 02 — Requirements

Traceability convention: every functional requirement (`FR-*`) references the **lock** it addresses (L1 cognitive, L2 ergonomic, L3 psychological — see [01-context-and-needs.md](01-context-and-needs.md) §3.4) or the **user-test finding** (R1–R4, §7). Priorities use MoSCoW for the pilot release.

---

## 1. Actors

| Actor | Description |
|---|---|
| **Senior** | CMR beneficiary taking medication. May be *managed* (paired by a caregiver, no password, no phone number required) or *autonomous* (signed up with their own phone number). |
| **Caregiver (Aidant)** | Family member linked to one or more seniors. A link is **PRIMARY** (can manage treatments and settings) or **SECONDARY** (read + alerts). |
| **System** | Background workers: dose materialisation, escalation, notification dispatch. |
| **Ops / DPO** | Operates the platform, handles data-subject requests; never sees health data in clear outside audited procedures. |

---

## 2. Functional requirements

### 2.1 Onboarding & identity

| ID | Requirement | Trace | Priority |
|---|---|---|---|
| FR-01 | The app opens on a **mode choice** screen (Senior / Aidant) with a language toggle (العربية / Français). | L2 | Must |
| FR-02 | A caregiver signs in with a **Moroccan mobile number + 6-digit one-time code** (SMS). No password. | L2 | Must |
| FR-03 | A caregiver can **create a managed senior profile** (name, language, birth year, relationship) and becomes its PRIMARY caregiver. | L2, L3 | Must |
| FR-04 | A caregiver generates a **6-digit pairing code** (valid 15 min, single use, max 5 attempts); entering it on the senior's phone binds that device to the senior profile — **no password for the senior**. | L2 | Must |
| FR-05 | At pairing, the senior sees who will follow their intakes and gives **explicit consent** (recorded with timestamp). | Law 09-08 | Must |
| FR-06 | An autonomous senior can sign up with their own number (FR-02 flow, senior role) and **invite a caregiver** with an invitation code. | Flow 1b, L3 | Should |
| FR-07 | The senior can see their connected family members and **revoke** a link at any time. | Law 09-08, L3 | Must |
| FR-08 | Sessions use short-lived access tokens and rotating refresh tokens bound to the device; refresh-token reuse revokes the whole session family. | Security | Must |

### 2.2 Treatments

| ID | Requirement | Trace | Priority |
|---|---|---|---|
| FR-10 | Search a **medication catalogue** (name, strength, form) — the senior never has to type a medication name. | L2 | Must |
| FR-11 | A PRIMARY caregiver creates/edits/pauses/archives a treatment: medication, dose quantity & unit, intake times, days of week, start/end dates, meal instruction, pill colour, notes, stock. | L2, Flow 1a | Must |
| FR-12 | An autonomous senior can add a treatment from the catalogue with **time chips** (Matin 08:00 · Midi 13:00 · Soir 20:00 · custom). Disabled when cognitive-safety mode is on. | Flow 1b | Should |
| FR-13 | Each treatment has a **minimum interval** between two intakes (default: 2 h, configurable) used by the double-dose guard. | R4 | Must |
| FR-14 | Concurrent edits are detected (optimistic locking) and the second writer is asked to reload. | Integrity | Must |
| FR-15 | Stock decreases on each confirmed intake; a **low-stock alert** is sent to caregivers under the threshold. | L3 | Could |

### 2.3 Reminders (Senior device)

| ID | Requirement | Trace | Priority |
|---|---|---|---|
| FR-20 | Reminders are **scheduled locally** on the senior's device and fire at the exact time **even without network**. | L1 | Must |
| FR-21 | A reminder starts with a configurable **soothing intro** (none · Basmala · invocation), then a **voice message** naming the medicine and dose in the senior's language. | R1, R2 | Must |
| FR-22 | Reminders **repeat** every *N* minutes (default 10) up to *M* times (default 3) until the intake is recorded, then stop on all devices. | R3 | Must |
| FR-23 | In **cognitive-safety mode**, repeated reminders are phrased as a **question** ("Avez-vous déjà pris… ?") and never as an order. | R4 | Must |
| FR-24 | The reminder offers **three big actions**: "Oui, je l'ai pris" · "Pas maintenant" · "Rappelez-moi dans 15 min". Actions are also available from the notification itself. | L1, L2 | Must |
| FR-25 | One strong, progressive alert per dose — never a burst of notifications. | Prototype | Must |

### 2.4 Intake confirmation & safety

| ID | Requirement | Trace | Priority |
|---|---|---|---|
| FR-30 | **One-tap confirmation** records the intake with the actual time; works offline and syncs later. | L1 | Must |
| FR-31 | Confirmations are **idempotent** (client event id): retries and offline replays never create duplicates. | Integrity | Must |
| FR-32 | **Double-dose guard — already taken:** confirming a dose that is already recorded shows "Vous avez déjà pris ce médicament à HH:MM — ne le reprenez pas", records an attempt and alerts caregivers. | R4 | Must |
| FR-33 | **Double-dose guard — too soon:** confirming a dose of the same treatment within its minimum interval requires an explicit acknowledgement; in cognitive-safety mode it is **blocked** for the senior (a caregiver can still record it). Any accepted too-soon intake triggers a **critical** caregiver alert. | R4 | Must |
| FR-34 | A caregiver can record an intake on behalf of the senior (e.g. during a visit). | L3 | Should |
| FR-35 | A late confirmation (after the dose was marked missed, e.g. offline phone) is accepted and reclassified as *taken late*. | Integrity | Must |

### 2.5 Escalation & caregiver alerts

| ID | Requirement | Trace | Priority |
|---|---|---|---|
| FR-40 | If a dose is not confirmed **30 min** (configurable) after schedule (+ snooze), caregivers receive a **"late" push**. | R3, L3 | Must |
| FR-41 | If not confirmed after **2 h** (configurable), the dose is marked **missed** and caregivers are notified. | L3 | Must |
| FR-42 | Escalation is computed **server-side**, so it works even if the senior's phone is off. | L3 | Must |
| FR-43 | Caregivers have an **alerts feed** (late, missed, double-dose, low stock) and can acknowledge alerts; acknowledgement is shared between caregivers of the same senior. | L3 | Must |

### 2.6 Dashboards & progress

| ID | Requirement | Trace | Priority |
|---|---|---|---|
| FR-50 | Caregiver home lists linked seniors with today's progress (e.g. "3/4 pris") and unread alerts. | L3 | Must |
| FR-51 | Senior dashboard (caregiver side): today's doses grouped by Matin / Après-midi / Soir with status, today's rate, 7-day adherence. | L3 | Must |
| FR-52 | Dashboard updates in **real time** when the senior confirms (no refresh). | L3 | Must |
| FR-53 | Senior home: today's doses in large cards, the next dose highlighted, a simple progress ring. | L1, L2 | Must |
| FR-54 | Senior progress: 7-day view (day → x/y + icon), no complex charts; family status card ("Connecté à : Sarah (Fille)"). | Prototype | Must |
| FR-55 | History with filters for caregivers (per treatment, per period). | L3 | Should |

### 2.7 Settings, privacy & data-subject rights

| ID | Requirement | Trace | Priority |
|---|---|---|---|
| FR-60 | Senior settings (by caregiver or senior): language, voice on/off, intro type, repeat interval and count, escalation delay, cognitive-safety mode, text size. | R1–R4 | Must |
| FR-61 | **Data access & portability:** a user can export all their data (JSON). | Law 09-08 | Must |
| FR-62 | **Erasure:** a user can delete their account; personal data is erased/anonymised, legally-required audit records are retained pseudonymised. | Law 09-08 | Must |
| FR-63 | Every read/write of a senior's health data by someone else is **audited** (who, what, when). | Law 09-08 | Must |

---

## 3. Key acceptance criteria (Gherkin)

```gherkin
Feature: Double-dose guard (R4)

  Scenario: Senior tries to confirm a dose already taken
    Given Ahmed's 08:00 Metformine dose was confirmed at 08:05
    When Ahmed taps "Oui, je l'ai pris" on the same dose at 08:20
    Then the intake is NOT recorded a second time
    And Ahmed sees "Vous avez déjà pris ce médicament à 08:05"
    And his caregivers receive a "double-dose attempt" alert

  Scenario: Too-soon intake in cognitive-safety mode
    Given Ahmed has cognitive-safety mode enabled
    And his Amlodipine has a minimum interval of 12 hours
    And he took Amlodipine at 08:02
    When he tries to confirm the 20:00 dose at 09:00
    Then the confirmation is blocked
    And Ahmed is invited to call his family
    And his caregivers receive a critical alert

Feature: Escalation (R3, L3)

  Scenario: Dose not confirmed
    Given Ahmed's 20:00 dose is pending and his phone is switched off
    When it is 20:30
    Then Sarah receives "Ahmed n'a pas encore confirmé sa prise de 20:00"
    When it is 22:00 and the dose is still pending
    Then the dose is marked missed and Sarah is notified

Feature: Offline confirmation (FR-30, FR-31, FR-35)

  Scenario: Confirmation while offline
    Given Ahmed's phone has no network
    When he confirms his 08:00 dose at 08:03
    Then the home screen shows the dose as taken immediately
    And the confirmation is synced when the network returns, with takenAt = 08:03
    And replaying the same confirmation does not create a duplicate
```

---

## 4. Non-functional requirements

### 4.1 Reliability & performance

| ID | Requirement |
|---|---|
| NFR-01 | **Reminder punctuality:** ≥ 99 % of reminders fire within 60 s of schedule, network or not. |
| NFR-02 | **API availability:** 99.9 % monthly for intake and dashboard endpoints (≈ 43 min/month error budget). |
| NFR-03 | **Latency:** p95 < 300 ms for reads, < 500 ms for intake writes, at 3× the forecast peak. |
| NFR-04 | **Escalation latency:** caregiver "late" push sent ≤ 2 min after the deadline (p95). |
| NFR-05 | **Durability:** RPO ≤ 5 min, RTO ≤ 1 h (PITR backups, multi-AZ database). |
| NFR-06 | **Idempotency:** every mutating mobile call carries an idempotency key; at-least-once delivery, exactly-once effect. |
| NFR-07 | **Horizontal scalability:** stateless API pods; background workers safe with N replicas (row locking with `SKIP LOCKED`). |

### 4.2 Accessibility & usability (senior space)

| ID | Requirement |
|---|---|
| NFR-10 | WCAG 2.1 **AA** minimum; **AAA contrast (7:1)** for senior-space text and primary actions. |
| NFR-11 | Touch targets ≥ **64 dp** in the senior space (above the 44 pt/48 dp platform minimum). |
| NFR-12 | Body text ≥ 20 sp, primary labels ≥ 24 sp; respects the OS font scale up to 200 % without truncating actions. |
| NFR-13 | Maximum navigation depth of 2 in the senior space; every screen has one primary action. |
| NFR-14 | Every action has an icon + label + screen-reader label; colour is never the only signal. |
| NFR-15 | Full **RTL** support for Arabic; voice prompts in Arabic and French. |
| NFR-16 | Works on entry-level Android (2 GB RAM), Android 8+ equivalent API level supported by the current React Native release; cold start < 3 s. |

### 4.3 Security & privacy

| ID | Requirement |
|---|---|
| NFR-20 | Compliance with **Law 09-08** (personal data, CNDP declaration/authorisation for health data, explicit consent, access/rectification/opposition rights) and **Law 05-20** (cybersecurity) / DGSSI guidelines. |
| NFR-21 | Data hosted **in Morocco**; no health data sent to third-party analytics. Push payloads contain **no medication names** when the device is locked (configurable privacy level). |
| NFR-22 | TLS 1.2+ (1.3 preferred) in transit; encryption at rest (database volumes and backups); secrets in a vault, never in images. |
| NFR-23 | OTP: 6 digits, 5-min TTL, max 5 attempts, HMAC-hashed at rest, rate-limited per phone and per IP. |
| NFR-24 | Authorisation is enforced server-side on every resource (no IDOR) and covered by automated tests. |
| NFR-25 | Tokens stored in the platform secure enclave/keystore (`expo-secure-store`); no PII in logs (structured logging with redaction). |
| NFR-26 | OWASP ASVS L2 / MASVS-L1 as the security verification baseline; dependency and container scanning in CI. |

### 4.4 Maintainability & operability

| ID | Requirement |
|---|---|
| NFR-30 | Typed end-to-end (TypeScript strict); shared contract package validated at runtime (zod). |
| NFR-31 | ≥ 80 % line coverage on domain logic; integration tests on a real PostgreSQL engine; e2e API tests in CI. |
| NFR-32 | Observability: structured JSON logs with correlation ids, Prometheus metrics (RED + business metrics), OpenTelemetry-ready traces, health probes. |
| NFR-33 | Zero-downtime deploys (rolling), backward-compatible migrations (expand → migrate → contract). |
| NFR-34 | Every architecturally significant decision is recorded as an ADR. |

---

## 5. Capacity assumptions (used for sizing)

| Parameter | Value |
|---|---|
| Seniors (base scenario, year 3) | 52,000 (design for 100,000) |
| Caregivers per senior | 1.5 |
| Doses per senior per day | 6 (polypharmacy, 2–3 intake times) |
| Doses/day at design load | 600,000 |
| Peak window | 08:00 and 20:00 — 30 % of daily doses within 15 min |
| Peak write rate | 600,000 × 0.3 / 900 s ≈ **200 intakes/s** (+ retries → design 500 req/s) |
| Storage | ~250 B/dose row → ~55 GB/year with indexes at design load (partition by month) |

See [03-architecture.md](03-architecture.md) §8 for the derived sizing.
