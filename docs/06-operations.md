# 06 — Operations

How SeniorCare runs in production: service levels, deployment, monitoring, and what the on-call engineer does
when an alert fires. Alert rules live in [`infra/observability/prometheus-rules.yaml`](../infra/observability/prometheus-rules.yaml)
and link to the runbooks below.

## 1. Service level objectives

| SLI | SLO (28 days) | Source |
|---|---|---|
| API availability: share of non-5xx responses | **99.9 %** (≈ 40 min budget) | `seniorcare_http_request_duration_seconds_count` |
| Intake confirmation latency p95 | **< 500 ms** | same, routes matching `intake` |
| Read latency p95 | **< 300 ms** | same |
| Escalation punctuality: "late" push ≤ 2 min after the deadline | **99 %** | sweep every 30 s + outbox every 5 s |
| Reminder punctuality on the phone | **99 %** within 60 s | local notifications, not on the server's critical path (ADR-0002) |

Error-budget policy: when more than half of the monthly budget is spent, feature releases pause and the next
sprint starts with the reliability items from the post-mortems.

## 2. Topology (summary)

- **api** pods (HPA 3–12): HTTP + Socket.IO, stateless.
- **worker** pods (2): materialiser and tz realignment, escalation sweeper, notification outbox. Replicas
  cooperate through `FOR UPDATE SKIP LOCKED`.
- **PostgreSQL 17**, managed with multi-AZ standby and point-in-time recovery; **Redis** for Socket.IO fan-out
  only (losing it degrades live updates, never data).
- Everything in a Moroccan data centre; Vault for secrets; Argo CD for GitOps.

## 3. Release process

1. A merge to `main` runs CI, which scans and pushes `ghcr.io/hamoudiayoub/seniorcare-api:sha-<commit>`
   (and `:main`). Argo CD Image Updater, configured in the GitOps cluster, rolls **staging** to the new tag.
2. Smoke test on staging: sign-in, pairing, intake, a forced escalation; the k6 peak test for risky changes.
3. Promotion to **production** is a pull request that changes the production overlay tag to the same SHA:
   reviewed, auditable, revertible.
4. Argo CD runs the **PreSync migration Job**, then rolls the deployments (`maxUnavailable: 0`).
   Migrations are expand/contract: a release never drops something the previous release still reads.
5. **Rollback** = revert the promotion PR. Forward-fix only when a migration cannot be reversed.

Mobile releases go through EAS (`preview` → internal testers at the CMR centre → `production` store
release). Over-the-air updates are restricted to JavaScript fixes compatible with the installed native
build.

## 4. Backups and disaster recovery

| Objective | Target | Mechanism |
|---|---|---|
| RPO | ≤ 5 min | continuous WAL archiving (PITR) to a second Moroccan site |
| RTO | ≤ 1 h | standby promotion; manifests re-applied by Argo CD on the DR cluster |
| Restore test | quarterly | restore into staging and run the PostgreSQL smoke test |

During a full outage the **phones keep reminding**: the offline plan and local notifications do not need the
server, and confirmations queue in the outbox until the API is back. What stops is caregiver escalation,
which is why the sweeper alerts page immediately.

## 5. Runbooks

### Runbook: API errors
Alert `SeniorCareErrorBudgetBurn`.
1. Grafana "SeniorCare — Overview" → *Errors by status*: is it one route or all?
2. All routes: check `/health/ready` of the pods (`kubectl -n seniorcare get pods`), database connectivity
   and the last deployment (`kubectl rollout history deploy/seniorcare-api`). Recent deploy → roll back.
3. One route: search the logs by `route` and take a `requestId`; every log line and problem+json response
   carries it.
4. Database saturation: check connections (`DB_POOL_MAX` × pods must stay under the server's limit).

### Runbook: latency
Alert `SeniorCareIntakeLatencyHigh`.
1. Is it the 08:00/13:00/20:00 peak? Check the HPA (`kubectl get hpa`) and event-loop lag.
2. Lock contention on `doses`: look for long transactions in `pg_stat_activity`.
3. Scale out manually if the HPA is at its maximum, then open a capacity ticket.

### Runbook: worker stalled
Alerts `SeniorCareEscalationSweeperStalled`, `SeniorCareOutboxStalled`. **Families are not being told
about missed doses: treat as an incident.**
1. `kubectl -n seniorcare get pods -l app.kubernetes.io/name=seniorcare-worker` and their logs
   (`Job escalation failed …`).
2. Database reachable? A failing query loops with errors, and the metric shows no successful iterations.
3. Restart the worker deployment. The sweeper catches up on its own: deadlines are stored in
   `next_escalation_at`, so nothing is lost while it was down.
4. After recovery, look for alerts created late and inform the CMR support team.

### Runbook: push
Alert `SeniorCarePushDeliveryFailing`.
1. *Push notifications* panel: `retry` (provider errors) or `dead` (given up after the retries)?
2. Check the Expo and APNs/FCM status pages and the `EXPO_ACCESS_TOKEN` expiry.
3. Invalid device tokens are removed automatically; a spike of `no_device` means caregivers lost
   notification permission (product issue, not an outage).

### Runbook: outdated tzdata
Alert `SeniorCareOutdatedTzdata`, or a pod refusing to start with `OutdatedTzdataError`.
1. The Node runtime image predates a time-zone rule change (ADR-0009). Merge the Dependabot PR for the
   Node image or bump `NODE_IMAGE` in `apps/api/Dockerfile`, and release.
2. On the first worker iteration the realignment job fixes the instants of upcoming doses
   (log line `Realigned N upcoming dose(s)`).
3. Phones pick up corrected reminders at their next plan sync (≤ 15 min, or app start).

### Runbook: double-dose spike
Alert `SeniorCareDoubleDoseAttemptsSpike` (ticket, not a page: each attempt has already alerted its family).
1. *Caregiver alerts by type* panel: one senior or many? A single senior with repeated attempts is a care
   situation for the family, not a defect.
2. Many seniors at once, right after a mobile or API release: suspect duplicate or mistimed reminders.
   Compare the reminder plan of an affected senior with their doses (wrong hour → tzdata runbook).
3. Confirmed defect: roll back the release, then inform the CMR support team so families can be reassured.

### Runbook: OTP abuse
Symptom: spike of `POST /v1/auth/otp/request` or SMS provider invoice alarm.
1. Per-phone (3 per 10 min) and per-IP limits already apply; check that `TRUST_PROXY` is set (otherwise
   all clients share the ingress IP).
2. Block abusive ranges at the ingress; lower `THROTTLE_LIMIT` temporarily.

## 6. Day-2 tasks

| Task | Frequency |
|---|---|
| Review Dependabot, CodeQL and Trivy findings | weekly |
| Check error-budget consumption and alert noise | weekly |
| Rotate `JWT_SECRET` in Vault (rolling restart; apps silently refresh their 15-min access token) | every 6 months |
| Rotate `HASH_PEPPER` only after a suspected leak: it also invalidates every refresh token, so all users sign in again and senior phones must be paired again | incident only |
| Restore test, DR drill | quarterly |
| Review access to production and to Vault | quarterly |
