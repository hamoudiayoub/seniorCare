# 04 — Security & Privacy

SeniorCare processes **health data of elderly people**: which medicines they take and whether they took them.
That is sensitive data under Moroccan **Law 09-08**, and the users are among the most exposed to fraud and
manipulation. Security is therefore a product requirement (NFR-20…26), not an afterthought.

Baseline: **OWASP ASVS L2** for the API, **OWASP MASVS-L1** for the app, DGSSI guidance under **Law 05-20**.

## 1. Data inventory and classification

| Data | Where | Class | Protection |
|---|---|---|---|
| Phone number (caregivers, autonomous seniors) | `users.phone_e164` | Personal | TLS, encrypted volume, never logged (pino redaction) |
| Display name, birth year, relationship | `users`, `senior_profiles`, `care_links` | Personal | Same |
| Treatments, doses, intakes, adherence | `treatments`, `doses` | **Health (sensitive)** | Access only through an active care link; audit trail |
| Caregiver alerts | `alerts`, push payloads | **Health** | Privacy mode removes medicine names from pushes |
| OTP codes, pairing codes, refresh tokens | `otp_challenges`, `pairing_codes`, `refresh_tokens` | Secret | Stored as **HMAC-SHA-256 with a server pepper**, never in clear |
| Device push tokens | `devices` | Technical | Deleted with the device / account |
| Audit log | `audit_logs` | Accountability | Append-only from the application; no health values in metadata |

Nothing leaves Morocco: database, backups, logs and the secret store are hosted in a Moroccan data centre
(ADR-0008). Push notifications go through Expo/APNs/FCM, which is why their content is minimised (§4.3).

## 2. Threat model (STRIDE)

Scope: senior app, caregiver app, API, workers, PostgreSQL, Redis, push and SMS providers.

| Threat | Example | Mitigations (implemented) |
|---|---|---|
| **S**poofing | Someone signs in with a caregiver's phone number | 6-digit OTP, 5-min TTL, 5 attempts max, 3 codes / 10 min per phone, global rate limit per IP; OTP hashed at rest |
| | A stolen pairing code is used to impersonate a senior's phone | Pairing codes are single-use, short-lived, issued only by a linked caregiver; the senior must give explicit consent on the device |
| | Replay of a stolen refresh token | Refresh tokens **rotate on every use**; reuse of an old token revokes the whole session family (`REFRESH_TOKEN_REUSED`) |
| **T**ampering | Forged intake to hide a missed dose, or to fake adherence | Server-side policy (`evaluateIntake`) under a row lock; `clientEventId` uniqueness; caregiver-recorded intakes carry `recorded_by`; audit events |
| | Client sends a future `occurredAt` | Clamped to server time beyond the allowed clock skew |
| **R**epudiation | "I never changed that treatment" | `audit_logs` entries for sign-in, pairing, consent, treatment changes, caregiver intakes, link revocation, exports and erasure, with actor, request id and IP |
| **I**nformation disclosure | IDOR: caregiver A reads senior B's doses | Every senior-scoped route goes through `AccessService` (active care link + role); e2e tests assert 403/404 for strangers (NFR-24) |
| | Medicine names on a locked screen | Privacy mode: neutral push text ("a medicine") |
| | Secrets or PII in logs | pino redaction of `authorization`, cookies, `phone`, `code`, `refreshToken`; no request bodies logged |
| | Metrics or docs exposed publicly | Ingress routes only `/v1` and `/socket.io`; Swagger disabled in production |
| **D**enial of service | OTP SMS flooding (cost + harassment) | Per-phone OTP quota + per-IP throttling; `TRUST_PROXY` so limits apply to the client, not the ingress |
| | Reminder peak at 08:00 | HPA with fast scale-up; reminders are local on the phone, so the API is not on the critical path of ringing |
| **E**levation of privilege | A secondary family member edits treatments | Care-link roles checked per action: `SECONDARY` caregivers follow and receive alerts; only the `PRIMARY` caregiver edits treatments and settings, records intakes, invites and revokes |
| | Senior device token used on caregiver routes | Role claim in the JWT + route guards; senior tokens are scoped to their own plan |

Residual risks and their owners are tracked in [07-roadmap.md](07-roadmap.md) (e.g. certificate pinning,
device attestation).

## 3. Authentication & sessions

- **Caregivers / autonomous seniors:** phone OTP. No passwords to forget or share, which matches the
  population (ADR-0005).
- **Managed seniors:** no credentials at all. The caregiver creates a pairing code; the senior's phone
  exchanges it once, after an explicit consent screen.
- **Tokens:** JWT access token (15 min, HS256, `iat`/`exp` checked against an injectable clock) plus an
  opaque refresh token (30 days, rotated, reuse-detected). On the phone they live in the **Keychain /
  Android Keystore** (`expo-secure-store`, `AFTER_FIRST_UNLOCK`, so the "I took it" notification action works
  while the phone is locked).
- **Sign-out** revokes the refresh token server-side; account erasure revokes every session.

## 4. Privacy by design (Law 09-08)

### 4.1 Legal basis and CNDP
- Processing of health data requires a **CNDP authorisation** before the pilot (filed by CMR as data
  controller; SeniorCare's operator acts as processor under a written agreement).
- The legal basis is **explicit consent** of the senior (pairing screen) and of each caregiver (invitation).

### 4.2 Data-subject rights — implemented endpoints
| Right | Implementation |
|---|---|
| Information | Consent screen + privacy notice in French and Arabic |
| Access / portability | `GET /v1/me/export` → complete JSON export (caregiver "Exporter mes données") |
| Rectification | `PATCH /v1/me`, treatment and settings editing |
| Opposition / consent withdrawal | `DELETE /v1/care-links/{id}` stops a caregiver's access immediately |
| Erasure | `DELETE /v1/me` revokes every session and care link, deletes a senior's treatments, doses, alerts and pairing codes, and anonymises the user record (name and phone removed); the audit log keeps only the fact of erasure |

### 4.3 Minimisation
- Push payloads carry ids and a short text; with **privacy mode** the medicine name is replaced by a neutral
  label. Local reminders on the senior's phone never leave the device.
- No third-party analytics or advertising SDKs in the app.
- Retention policy (to be confirmed with the CMR DPO): doses and intakes 24 months, then aggregated; audit
  logs 5 years; expired OTP and pairing challenges deleted. Expired challenges are already unusable; the
  scheduled purge job is on the roadmap.

## 5. Platform & supply chain

| Control | Where |
|---|---|
| TLS 1.2+ at the ingress (cert-manager), HSTS and security headers (helmet) | `infra/k8s/base/ingress.yaml`, `app.setup.ts` |
| Non-root, read-only root filesystem, all capabilities dropped, seccomp, Pod Security `restricted` | `infra/k8s/base/*.yaml` |
| Default-deny NetworkPolicies, egress limited to DNS, data stores and HTTPS | `networkpolicy.yaml` |
| Secrets from Vault through External Secrets; nothing in Git or images | `externalsecret.yaml`, `.dockerignore` |
| Config validated at boot (zod); production refuses log SMS/push, OTP echo, demo seed, PGlite | `config/env.ts` |
| CodeQL (security-extended), Trivy image scan (fails on fixable criticals), Dependabot | `.github/` |
| Lockfile-exact installs (`npm ci`), no install scripts in the image build | `apps/api/Dockerfile` |

## 6. Mobile app (MASVS-L1)

- Tokens in secure storage only; no health data in AsyncStorage beyond the offline plan cache needed for
  reminders (wiped on sign-out together with scheduled notifications and the intake outbox).
- No secrets in the bundle: the only build-time variable is the API URL.
- Deep links (`seniorcare://`) only open screens; every action is confirmed in the UI and re-authorised by the API.
- Roadmap: certificate pinning and Play Integrity / App Attest (see roadmap).

## 7. Incident response

1. Detect: alerts (06-operations), CodeQL/Trivy findings, user reports through CMR support.
2. Contain: revoke sessions (`refresh_tokens`), rotate `JWT_SECRET`/`HASH_PEPPER` in Vault (rolling restart;
   a pepper rotation signs everyone out and senior phones must be paired again), disable a compromised
   caregiver link.
3. Notify: CMR DPO, and the CNDP and affected users without undue delay when personal data is breached.
4. Learn: blameless post-mortem, new test or rule that would have caught it.
