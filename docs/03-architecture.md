# 03 — Architecture

This document describes the target architecture of SeniorCare using the C4 model, the key runtime flows, the data model and the deployment view. Decisions are justified in the [ADRs](adr/).

---

## 1. Architectural drivers

| Driver | Consequence |
|---|---|
| Reminders must fire **on time without network** (NFR-01) | Reminders are scheduled **on the device** from a synced plan; the server is the source of truth, not the alarm clock. → [ADR-0002](adr/0002-local-first-reminders.md) |
| Escalation must work **when the senior's phone is off** (FR-42) | Escalation runs **server-side** in a durable, idempotent worker. → [ADR-0004](adr/0004-db-backed-escalation-sweeper.md) |
| **Double dose** is a patient-safety hazard (R4) | Single server-side decision point in a transaction + local guard on device; idempotent intake events. → [ADR-0006](adr/0006-idempotent-intake-and-double-dose-guard.md) |
| Seniors cannot manage passwords (L2) | Password-less **device pairing** for seniors, phone OTP for caregivers. → [ADR-0005](adr/0005-passwordless-pairing.md) |
| Health data, Law 09-08, sovereign hosting | Modular monolith on CMR-controlled infrastructure, audit trail, consent records. → [ADR-0008](adr/0008-sovereign-hosting-and-privacy.md) |
| Small team, fast iteration, one codebase for Android + iOS | TypeScript end-to-end, shared contracts, Expo/React Native. → [ADR-0001](adr/0001-typescript-monorepo.md), [ADR-0007](adr/0007-modular-monolith-nestjs.md) |

---

## 2. System context (C4 — Level 1)

```mermaid
C4Context
title SeniorCare — System context
Person(senior, "Senior (CMR beneficiary)", "Takes medication at home; low digital literacy")
Person(caregiver, "Family caregiver (Aidant)", "Configures treatments, supervises adherence remotely")
Person(ops, "CMR Ops / DPO", "Runs the platform, handles data-subject requests")
System(seniorcare, "SeniorCare platform", "Mobile app (Senior + Aidant spaces) and backend")
System_Ext(sms, "SMS gateway (Moroccan operator/aggregator)", "Delivers one-time codes")
System_Ext(push, "Push services (FCM / APNs via Expo Push)", "Delivers caregiver alerts and wake-ups")
System_Ext(iam, "CMR IAM (future)", "Beneficiary identity federation (OIDC)")
Rel(senior, seniorcare, "Receives reminders, confirms intakes", "Android/iOS app")
Rel(caregiver, seniorcare, "Configures, monitors, receives alerts", "Android/iOS app")
Rel(ops, seniorcare, "Operates, audits")
Rel(seniorcare, sms, "Sends OTP", "HTTPS")
Rel(seniorcare, push, "Sends notifications", "HTTPS")
Rel(seniorcare, iam, "Federates identity (roadmap)", "OIDC")
```

---

## 3. Containers (C4 — Level 2)

```mermaid
flowchart LR
  subgraph Device["Senior / Caregiver phone"]
    APP["Mobile app<br/>Expo · React Native · TypeScript<br/>Senior space + Aidant space"]
    LOCAL[("Local store<br/>plan cache · intake outbox<br/>SecureStore tokens")]
    OSN["OS notification scheduler<br/>(AlarmManager / UNUserNotificationCenter)"]
    APP --- LOCAL
    APP -- schedules --> OSN
  end

  subgraph CMR["CMR sovereign infrastructure (Kubernetes)"]
    GW["Ingress / API gateway<br/>TLS · WAF · rate limiting"]
    API["SeniorCare API<br/>NestJS modular monolith<br/>REST /v1 + WebSocket"]
    WRK["Workers (same image, worker role)<br/>dose materialiser · escalation sweeper · outbox dispatcher"]
    PG[("PostgreSQL 16<br/>primary + replica · PITR")]
    RDS[("Redis<br/>WebSocket fan-out · rate-limit counters")]
    OBS["Observability<br/>Prometheus · Grafana · Loki · OTel"]
    GW --> API
    API --> PG
    WRK --> PG
    API --- RDS
    WRK --- RDS
    API -.metrics/logs.-> OBS
    WRK -.metrics/logs.-> OBS
  end

  APP -- "HTTPS REST (JSON, zod-validated)" --> GW
  APP <-- "WebSocket (caregiver live updates)" --> GW
  WRK -- push --> PUSH["Expo Push → FCM / APNs"]
  API -- OTP --> SMS["SMS gateway"]
  PUSH --> APP
```

| Container | Technology | Responsibility |
|---|---|---|
| Mobile app | Expo SDK 58, React Native, expo-router, TanStack Query, Zustand, i18next | Both spaces, local reminder scheduling, offline outbox, TTS voice, RTL |
| Shared package | TypeScript, zod, Luxon | API contracts, schedule expansion, adherence maths, double-dose policy, reminder planning — **the same code runs on the phone and on the server** |
| API | NestJS 11, Drizzle ORM, Socket.IO, pino, prom-client | Auth, treatments, doses, adherence, alerts, realtime, audit |
| Workers | Same image, `ROLE=worker` | Materialise doses, escalate, dispatch notifications (outbox) |
| PostgreSQL | 16+ | System of record; row-level locking for safe concurrency |
| Redis | 7 | Socket.IO adapter (multi-pod fan-out), throttling store |

---

## 4. API components (C4 — Level 3)

```mermaid
flowchart TB
  subgraph API["apps/api (NestJS)"]
    direction TB
    AUTH["auth<br/>OTP · pairing · JWT · refresh rotation"]
    USERS["users / me<br/>profile · devices · export · erasure"]
    SEN["seniors & care-links<br/>profiles · settings · consent · invitations"]
    MED["medications<br/>catalogue search"]
    TRT["treatments<br/>CRUD · optimistic locking"]
    DOSE["doses<br/>materialisation · intake · snooze · sync"]
    ADH["adherence<br/>daily stats · streaks"]
    ALR["alerts<br/>feed · acknowledge"]
    ESC["escalation worker<br/>late / missed sweeper"]
    NOTIF["notifications<br/>outbox · push gateway"]
    RT["realtime<br/>Socket.IO gateway"]
    AUD["audit<br/>append-only access log"]
    COMMON["common<br/>config · clock · errors (RFC 9457) · guards · logging · metrics"]
  end
  SHARED["packages/shared<br/>contracts · policies · schedule maths"]
  DOSE --> SHARED
  ESC --> SHARED
  ADH --> SHARED
  TRT --> DOSE
  DOSE --> ALR
  ESC --> ALR
  ALR --> NOTIF
  ALR --> RT
  DOSE --> RT
  SEN --> AUD
  DOSE --> AUD
  TRT --> AUD
```

**Layering inside a module:** `controller` (HTTP, validation, authz) → `service` (use cases, transactions) → `repository/Drizzle` (persistence). Pure business rules live in `packages/shared` and are unit-tested without I/O. Infrastructure concerns (clock, push, SMS) are injected behind interfaces so they are swappable and deterministic in tests.

---

## 5. Key runtime flows

The numbering follows the prototype workflow (report Fig. 2.6): **1a/1b** configuration, **2–3** sync, **4–5** alert & validation, **6–8** adherence follow-up.

### 5.1 Configuration and synchronisation (flows 1a → 3)

```mermaid
sequenceDiagram
  autonumber
  actor Sarah as Caregiver (Sarah)
  participant CApp as Aidant app
  participant API
  participant DB as PostgreSQL
  participant SApp as Senior app (Ahmed)
  participant OS as OS scheduler
  Sarah->>CApp: Add "Metformine 500 mg, 08:00 & 20:00"
  CApp->>API: POST /v1/seniors/{id}/treatments
  API->>DB: INSERT treatment (+ audit) ; materialise next 7 days of doses
  API-->>CApp: 201 Created (version 1)
  API-->>SApp: push "plan-updated" (silent) + WS event
  SApp->>API: GET /v1/seniors/{id}/plan
  API-->>SApp: treatments + upcoming doses (72 h)
  SApp->>OS: cancel stale & schedule reminders (≤ 60 pending)
```

### 5.2 Reminder, validation and follow-up (flows 4 → 8)

```mermaid
sequenceDiagram
  autonumber
  participant OS as OS scheduler
  participant SApp as Senior app
  participant Out as Local outbox
  participant API
  participant DB
  participant RT as Realtime (WS)
  participant CApp as Aidant app
  OS-->>SApp: 08:00 reminder (notification + sound)
  SApp->>SApp: intro (Basmala) → TTS "Il est l'heure de prendre Metformine 500 mg"
  Note over SApp: Ahmed taps "Oui, je l'ai pris"
  SApp->>SApp: local guard (already taken? too soon?) → optimistic UI ✔
  SApp->>OS: cancel the repeat reminders of this dose
  SApp->>Out: enqueue {clientEventId, doseId, TAKEN, occurredAt}
  Out->>API: POST /v1/doses/{id}/intake (retry with backoff until ack)
  API->>DB: BEGIN; SELECT dose FOR UPDATE; evaluate policy; UPDATE; INSERT audit; COMMIT
  API-->>Out: 200 {status: TAKEN}
  API->>RT: dose.updated → room senior:{id}
  RT-->>CApp: live update "Metformine 08:00 ✔ pris à 08:03"
```

### 5.3 Escalation (server-side, phone off)

```mermaid
sequenceDiagram
  autonumber
  participant W as Escalation sweeper (every 30 s, N replicas)
  participant DB
  participant OB as Notification outbox
  participant D as Dispatcher
  participant P as Expo Push / FCM
  participant CApp as Aidant app
  W->>DB: SELECT due doses FOR UPDATE SKIP LOCKED LIMIT 500
  W->>DB: level 0→1 (late) or →2 (missed, status MISSED) ; INSERT alert ; INSERT outbox rows (same tx)
  D->>OB: claim PENDING rows (SKIP LOCKED)
  D->>P: send push (retry w/ exponential backoff, dead-letter after 8 attempts)
  P-->>CApp: "Ahmed n'a pas confirmé sa prise de 20:00"
```

### 5.4 Double-dose guard decision (single source of truth: `packages/shared/src/domain/intake-policy.ts`)

```mermaid
flowchart TD
  A[Intake request] --> B{Same clientEventId already applied?}
  B -- yes --> R0[Return previous result — idempotent replay]
  B -- no --> C{Dose already TAKEN?}
  C -- yes --> X1[Reject DOSE_ALREADY_TAKEN<br/>alert DOUBLE_DOSE_ATTEMPT]
  C -- no --> D{Too early? scheduledAt − 2 h}
  D -- yes --> X2[Reject DOSE_NOT_DUE]
  D -- no --> E{Same treatment taken < minInterval ago?}
  E -- no --> OK[Accept → TAKEN]
  E -- yes --> F{Cognitive-safety mode and actor is senior?}
  F -- yes --> X3[Reject INTAKE_BLOCKED_SAFETY<br/>alert CRITICAL]
  F -- no --> G{acknowledgeRisk = true?}
  G -- no --> X4[Reject INTAKE_TOO_SOON — ask confirmation]
  G -- yes --> OK2[Accept → TAKEN<br/>alert DOUBLE_DOSE_RECORDED CRITICAL]
```

---

## 6. Data model

```mermaid
erDiagram
  USERS ||--o| SENIOR_PROFILES : "is (role=SENIOR)"
  USERS ||--o{ DEVICES : owns
  USERS ||--o{ REFRESH_TOKENS : "has sessions"
  USERS ||--o{ CARE_LINKS : "caregiver side"
  SENIOR_PROFILES ||--o{ CARE_LINKS : "senior side"
  SENIOR_PROFILES ||--o{ PAIRING_CODES : issues
  SENIOR_PROFILES ||--o{ TREATMENTS : follows
  MEDICATIONS ||--o{ TREATMENTS : "catalogue ref"
  TREATMENTS ||--o{ DOSES : "materialises"
  SENIOR_PROFILES ||--o{ ALERTS : concerns
  DOSES ||--o{ ALERTS : triggers
  USERS ||--o{ NOTIFICATION_OUTBOX : receives
  USERS ||--o{ AUDIT_LOGS : "actor"

  USERS { uuid id PK; enum role; text phone_e164 UK; text display_name; enum locale; timestamptz deleted_at }
  SENIOR_PROFILES { uuid user_id PK; text timezone; bool cognitive_safety_mode; bool voice_enabled; enum intro_audio; int reminder_repeat_minutes; int reminder_max_repeats; int escalation_delay_minutes; int missed_after_minutes; bool self_managed }
  CARE_LINKS { uuid id PK; uuid senior_id FK; uuid caregiver_id FK; enum role; text relationship; enum status; timestamptz consented_at }
  PAIRING_CODES { uuid id PK; uuid senior_id FK; enum purpose; text code_hash; int attempts; timestamptz expires_at; timestamptz consumed_at }
  TREATMENTS { uuid id PK; uuid senior_id FK; uuid medication_id FK; text display_name; numeric dose_quantity; text dose_unit; text[] times_of_day; int[] days_of_week; date start_date; date end_date; int min_interval_minutes; numeric stock_quantity; enum status; int version }
  DOSES { uuid id PK; uuid treatment_id FK; uuid senior_id FK; timestamptz scheduled_at; date local_date; enum status; timestamptz taken_at; uuid client_event_id UK; int escalation_level; timestamptz snoozed_until }
  ALERTS { uuid id PK; uuid senior_id FK; uuid dose_id FK; enum type; enum severity; jsonb payload; timestamptz acknowledged_at }
  NOTIFICATION_OUTBOX { uuid id PK; uuid user_id FK; jsonb payload; enum status; int attempts; timestamptz next_attempt_at }
  AUDIT_LOGS { bigint id PK; uuid actor_id; text action; text resource_type; uuid resource_id; uuid senior_id; jsonb metadata; timestamptz created_at }
```

Notable constraints and indexes:
- `doses (treatment_id, scheduled_at)` **unique** → materialisation is idempotent (`ON CONFLICT DO NOTHING`).
- `doses (client_event_id)` **unique** → exactly-once intake effect.
- `doses (status, escalation_level, scheduled_at)` partial index `WHERE status = 'PENDING'` → the sweeper scans only open doses.
- `care_links (senior_id, caregiver_id)` unique where status ≠ REVOKED.
- `treatments.version` → optimistic locking (`If-Match`).
- At design load, `doses` and `audit_logs` are **range-partitioned by month** (pg_partman) with 24-month retention for doses and 5 years for audit (legal hold).

---

## 7. API surface (v1)

All endpoints are versioned under `/v1`, JSON, authenticated with `Authorization: Bearer <access JWT>`, errors as **RFC 9457 `application/problem+json`** with a stable `code`. The OpenAPI document is generated at `/docs` (non-production).

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/otp/request` · `POST /auth/otp/verify` · `POST /auth/pair` · `POST /auth/refresh` · `POST /auth/logout` |
| Me | `GET /me` · `PATCH /me` · `PUT /me/push-token` · `GET /me/export` · `DELETE /me` |
| Seniors | `POST /seniors` · `GET /seniors` · `GET /seniors/:id` · `PATCH /seniors/:id/settings` · `POST /seniors/:id/pairing-codes` · `POST /seniors/:id/invitations` · `GET /seniors/:id/care-links` |
| Care links | `POST /care-links/accept` · `DELETE /care-links/:id` |
| Catalogue | `GET /medications?q=` |
| Treatments | `GET/POST /seniors/:id/treatments` · `PATCH/DELETE /seniors/:id/treatments/:tid` |
| Doses | `GET /seniors/:id/doses?from&to` · `GET /seniors/:id/plan` · `POST /doses/:id/intake` · `POST /doses/:id/snooze` · `POST /sync/intakes` |
| Adherence | `GET /seniors/:id/adherence?from&to` |
| Alerts | `GET /alerts` · `POST /alerts/:id/acknowledge` |
| Realtime | Socket.IO namespace `/realtime` — events `dose.updated`, `alert.created`, `plan.updated` |
| Ops | `GET /health/live` · `GET /health/ready` · `GET /metrics` |

**Authorisation matrix**

| Action | Senior (self) | PRIMARY caregiver | SECONDARY caregiver |
|---|---|---|---|
| Read plan, doses, adherence | ✅ | ✅ | ✅ |
| Record intake / snooze | ✅ | ✅ (on behalf) | ❌ |
| Create / edit treatments | ✅ if `self_managed` and not cognitive-safety | ✅ | ❌ |
| Edit reminder & safety settings | ✅ (except disabling cognitive-safety) | ✅ | ❌ |
| Generate pairing code | ❌ | ✅ | ❌ |
| Invite caregiver | ✅ | ✅ | ❌ |
| Revoke a care link | ✅ (any) | own link | own link |
| Receive alerts | — | ✅ | ✅ |

---

## 8. Deployment & capacity

### 8.1 Environments

| Env | Purpose | Infra |
|---|---|---|
| `local` | Development | `docker compose` (PostgreSQL, Redis, API, worker) or PGlite in-memory |
| `ci` | Automated tests | GitHub Actions, PGlite (real PostgreSQL engine compiled to WASM) |
| `staging` | Pilot rehearsal, UAT with Open Lab | Kubernetes namespace, anonymised data |
| `production` | Pilot then national rollout | Kubernetes in the CMR datacentre (or sovereign Moroccan cloud), 2 availability zones |

### 8.2 Production topology

```mermaid
flowchart TB
  U[Mobile apps] --> LB[L7 load balancer + WAF<br/>TLS 1.3]
  subgraph K8s["Kubernetes cluster (CMR)"]
    LB --> ING[Ingress NGINX]
    ING --> APIP["api Deployment<br/>3–10 pods (HPA on CPU & p95)"]
    WRKP["worker Deployment<br/>2 pods (leaderless, SKIP LOCKED)"]
    APIP --> PGB[PgBouncer]
    WRKP --> PGB
    APIP --> RED[(Redis HA)]
  end
  PGB --> PGP[(PostgreSQL primary)]
  PGP -- streaming replication --> PGR[(Replica · AZ-b)]
  PGP -- WAL archive --> BK[(Encrypted backups<br/>PITR 30 days)]
```

### 8.3 Sizing (from [02-requirements.md](02-requirements.md) §5)

- Peak ≈ **200 intake writes/s** (design 500 req/s incl. reads/retries). One NestJS pod sustains ~300–500 simple req/s; **3 pods** give 2× headroom, HPA up to 10.
- Escalation: at most 30 % × 600 k = 180 k doses due in a 15-min window → the sweeper processes batches of 500 every 30 s per replica; 2 replicas → ~33 doses/s of capacity vs. ~40 % of doses typically pending at +30 min → comfortably below 2 min lag.
- Database: 4 vCPU / 16 GB primary is sufficient; the heavy table (`doses`) is append-mostly and partitioned.
- **Reminders cost the server nothing at peak**: they are scheduled on devices (ADR-0002). The peak is only confirmations.

---

## 9. Cross-cutting concerns

| Concern | Approach |
|---|---|
| Configuration | 12-factor; env validated at boot with zod; fails fast on misconfiguration |
| Errors | RFC 9457 problem details with stable machine codes (`DOSE_ALREADY_TAKEN`, …) mapped to localised messages on the device |
| Time | Injected `Clock`; all instants stored as `timestamptz` UTC; local times computed with IANA zone `Africa/Casablanca`; doses keyed by wall-clock slot and re-aligned after tz database updates, with a startup guard against stale tzdata (ADR-0009) |
| Idempotency | Client-generated UUID per intake/snooze; unique constraint; replay returns the original result |
| Concurrency | `SELECT … FOR UPDATE` on the dose row in intake transactions; `SKIP LOCKED` for workers; optimistic locking on treatments |
| Security | Helmet, CORS allow-list, throttling, JWT (15 min) + rotating refresh (30 days, device-bound, reuse detection), HMAC-hashed secrets, authz guard per senior |
| Privacy | Audit trail, consent records, data export/erasure endpoints, PII redaction in logs, minimal push payloads |
| Observability | pino JSON logs with `x-request-id`; Prometheus metrics (`http_request_duration_seconds`, `intakes_total{result}`, `escalations_total{level}`, `outbox_lag_seconds`); `/health/ready` checks DB |
| i18n | Contracts are language-neutral (codes); UI strings in `fr` / `ar` (RTL) on device; push texts localised server-side by recipient locale |

---

## 10. Repository layout

```
SeniorCare/
├── apps/
│   ├── api/            NestJS API + workers (Drizzle, PostgreSQL), Dockerfile
│   └── mobile/         Expo app — Senior & Aidant spaces
├── packages/
│   └── shared/         Contracts (zod), domain policies, schedule & adherence maths
├── infra/
│   ├── k8s/            Kustomize base + overlays (staging, production)
│   ├── observability/  Prometheus alert rules, Grafana dashboard
│   └── load/           k6 load test of the reminder peak
├── docs/               Context, requirements, architecture, ADRs, security, ops
└── .github/workflows/  CI (lint, typecheck, test, build, scan)
```
