# 01 — Context & Needs

> **Product:** SeniorCare — a synchronised, two-sided medication-adherence platform (Senior space + Family Caregiver space)
> **Sponsor:** Open Lab, Caisse Marocaine des Retraites (CMR) — *Silver Economy 2026* innovation programme
> **Origin:** PFA "Autonomie à domicile & risques" (INPT · Open Lab CMR · Soft Centre), Design Thinking study with CMR beneficiaries, user tests on 13 & 21 June 2026
> **Status of this document:** Baseline v1.0 — owned by Product. Changes go through PR review.

---

## 1. Executive summary

Moroccan retirees increasingly want to **age at home**, but home autonomy brings a silent, frequent and serious risk: **medication errors** — forgotten doses, wrong timing and, for people with cognitive decline, **double doses**. Families who live in another city carry permanent anxiety because they have no visibility.

Existing reminder apps (MyTherapy, mediteo) assume a digitally fluent, visually unimpaired, autonomous user who configures their own prescriptions. That assumption excludes the most vulnerable CMR beneficiaries.

SeniorCare answers with a **two-sided system**:

| Space | For whom | Core promise |
|---|---|---|
| **Senior** | The retiree | *"I only have to press one big button."* Loud, repeated, voiced reminders; one-tap confirmation; works offline; protects against double intake. |
| **Aidant** (caregiver) | Son/daughter/relative, possibly in another city | *"I know my parent is OK, and I'm told when they are not."* Remote treatment set-up, live adherence dashboard, escalation alerts. |

The design is evidence-based: every feature traces back to a field insight, one of the **three locks** (cognitive, ergonomic, psychological), or a finding of the June 2026 user tests.

---

## 2. Institutional context

### 2.1 The Caisse Marocaine des Retraites

Founded in 1930, the CMR is a strategic state institution managing the mandatory civil pension schemes of the Moroccan public sector.

| Indicator (source: PFA report, CMR data) | Value |
|---|---|
| Active contributors | **1,143,280** |
| Pension beneficiaries | **1,001,128** |
| Share of national active affiliates | 21 % |
| Share of all national pension beneficiaries | **44 %** |
| Staff | > 1,000 |
| Reserve funds | tens of billions of MAD |

**Strategic plan 2025–2027:** operational excellence, digital transformation, and a radically **client-centric** approach. The CMR is therefore not only a pension payer but a trusted, nation-wide touch point with the largest population of public-sector retirees in Morocco — the natural distribution channel for a Silver Economy service.

### 2.2 The Open Lab

The CMR Open Lab is an internal innovation lab (collective intelligence, intrapreneurship, faster modernisation). Its five expertise pillars: pension scheme management, actuarial steering, reserve-fund management, digital transformation, customer-experience optimisation. It gave the project direct access to real beneficiaries, their data and operational teams — and hosted the field research and user tests.

### 2.3 Why medication management (and not another Silver Economy topic)

The Silver Economy theme spans isolation, mobility, mental health, nutrition. Medication management was selected because it is simultaneously:

1. **the most frequent** risk observed at home (daily, multiple times a day, with polypharmacy),
2. **the most severe** (complications, emergency hospitalisation, irreversible loss of autonomy),
3. **the least well covered** by existing digital solutions for this population (see §6).

International evidence supports the size of the problem: the WHO report *Adherence to Long-Term Therapies: Evidence for Action* (2003) estimates that adherence to long-term therapies in developed countries averages around **50 %**, and is lower where resources are scarcer.

---

## 3. Problem space

### 3.1 Home autonomy and its risks

- Demographic transition in Morocco → growing senior population that wishes to stay in a familiar environment.
- **Polypharmacy** becomes the norm with age (several medicines, different dosages and times).
- Natural decline of short-term memory + isolation → **therapeutic non-adherence**: missed doses, dosage errors, time confusion.
- Family members often live in another city (Casablanca, Rabat…) and cannot be present every day.

### 3.2 Field research (Phase 01 — Empathy)

Semi-structured interviews and direct observation with senior CMR beneficiaries at CMR premises.

**Key verbatims**

> « Je prends tellement de médicaments que je ne sais plus ce que j'ai pris ce matin. »
> « Mon fils voudrait m'aider mais il habite à Casablanca — il ne peut pas être là tous les jours. »
> « Ces applications, c'est fait pour les jeunes. Moi je n'y comprends rien. »

**Empathy map (synthesis)**

| Says | Thinks | Does | Feels |
|---|---|---|---|
| "I don't know what I took this morning." | "I'm a burden for my children." | Keeps boxes on the table, relies on habit, sometimes skips when unsure. | Anxious about mistakes; ashamed of not mastering phones. |
| "Apps are for young people." | "If I press the wrong button I'll break something." | Asks neighbours/family to set up phones. | Isolated; reassured by a familiar voice. |

**Key learning:** the problem is not only technical (forgetting a pill) but deeply human — **isolation and the anxiety of the absent family**. This led to the **Caregiver module**, which did not exist in the initial concept.

### 3.3 Personas (Phase 02 — Definition)

#### P1 — Ahmed, 74, the senior (primary user)
- Retired teacher (CMR pensioner), lives alone in Fès. Widower.
- 4 medicines a day (hypertension, type-2 diabetes, cholesterol, aspirin).
- Android entry-level smartphone given by his children; uses WhatsApp voice notes, nothing else.
- Reduced visual acuity, mild short-term memory decline. Reads Arabic and French; most at ease with spoken Darija.
- **Frustrations:** small text, menus, English words, "too many notifications", not knowing whether he already took his pill.
- **Goal:** stay independent without worrying his children.

#### P2 — Sarah, 41, the family caregiver (primary user)
- Ahmed's daughter, engineer in Casablanca, two children, busy schedule.
- Calls her father every evening "to check he took his medicine".
- **Frustrations:** no visibility, anxiety, learning about problems too late.
- **Goal:** configure everything once, be alerted only when something is wrong.

#### P3 — Fatima, 68, the autonomous senior (secondary)
- Recently retired, comfortable with her phone, takes 2 medicines.
- Wants to add her own medicines (Flow 1b) and optionally share progress with her son.

#### P4 — Open Lab / CMR operations (stakeholder)
- Needs aggregated, anonymised adoption and impact indicators; zero exposure of individual health data.

### 3.4 The three locks

| Lock | Description | Design response |
|---|---|---|
| **L1 — Cognitive** | Short-term memory decline → forgotten doses, time confusion, risk of double intake. | Automatic reminders at the exact time, voiced and repeated until confirmed; **one-tap validation**; double-dose guard. |
| **L2 — Ergonomic (digital divide)** | Existing apps require heavy configuration unsuitable for non-digital seniors. | **Configuration delegated to the caregiver**; senior UI with no menus deeper than one level, big buttons, high contrast, no jargon, Arabic/French + voice. |
| **L3 — Psychological (isolation)** | No real-time link between the senior and family → permanent anxiety. | **Caregiver dashboard** with live adherence and reassurance/alert notifications; "connected to Sarah" family status visible to the senior. |

### 3.5 Problem statement

> **How might we secure seniors' medication intake at home through a digital solution, while guaranteeing inclusiveness across very heterogeneous digital skills and technological illiteracy?**

---

## 4. Value proposition (Phase 03 — Ideation)

**Customer profile**

| | Senior | Caregiver |
|---|---|---|
| Jobs | Take the right medicine at the right time; stay independent. | Make sure the parent is treated correctly; organise the treatment. |
| Pains | Fear of forgetting / double-taking; unreadable apps; shame. | Distance; anxiety; late discovery of problems; repetitive calls. |
| Gains | Serenity, autonomy, dignity, family connection. | Peace of mind, control, alerts only when needed. |

**Value map**

| Pain relievers | Gain creators |
|---|---|
| Strong progressive alert + voice; one-tap confirm; "already taken" protection. | Two synchronised spaces; remote configuration; weekly progress for motivation. |
| Delegated configuration; selection from a list instead of typing. | Family status card; shared progress (with consent). |

---

## 5. Prototype learnings (Phase 04)

Validated design principles that the production product keeps:

- **Mode choice at entry** (Senior / Aidant) — single, unambiguous entry point.
- **Senior journey = Alert → Validation → Progress.** No menu navigation beyond two levels (observed abandonment above that).
- **Big buttons, enlarged typography, high contrast, no technical jargon.**
- **Deliberately excluded** (although present in competitors):
  - free-text medication entry by the senior → replaced by list selection or delegation to the caregiver;
  - complex history charts on the senior side → simple visual progress indicator;
  - multiple push notifications → **one strong, progressive alert** (avoid desensitisation).
- Visual identity: **blue** for the Senior space, **green** for the Caregiver space; Arabic ⇄ French toggle always visible.

---

## 6. Competitive analysis

| Capability | MyTherapy | mediteo | **SeniorCare** |
|---|---|---|---|
| Medication reminders | ✅ | ✅ | ✅ |
| Intake history | ✅ | ✅ | ✅ (simplified for senior) |
| Configuration by a third party (caregiver) | ❌ | ❌ | ✅ **core** |
| Real-time family supervision | ❌ | ❌ | ✅ **core** |
| Escalation to family on missed dose | ❌ | ❌ | ✅ |
| Double-dose protection (cognitive profiles) | ❌ | ❌ | ✅ |
| Voice assistant reminder in Arabic/French | ❌ | ❌ | ✅ |
| Culturally adapted soothing intro (invocation) | ❌ | ❌ | ✅ |
| Designed for low digital literacy | ⚠️ | ⚠️ | ✅ |
| Data hosted in Morocco, Law 09-08 compliant | ❌ | ❌ | ✅ |

**Critical shared limit:** both competitors implicitly assume technical autonomy, intact visual acuity and enough digital mastery to configure prescriptions — and offer **no caregiver module and no collaborative feature**. Given the measured digital divide among CMR beneficiaries, they de facto exclude the most vulnerable profiles. The two-sided architecture is therefore a genuine market innovation, not a duplicate.

---

## 7. User-test feedback (Phase 05 — 13 & 21 June 2026, CMR reception centre)

Tests with real beneficiaries confirmed the architecture and produced **four mandatory improvements**, all part of the v1 scope:

| # | Feedback | Production requirement |
|---|---|---|
| R1 | The reminder should **start with a Quranic verse or an invocation** so the senior is not startled. | Configurable soothing intro (none / Basmala / invocation / family-recorded message) played before the reminder. |
| R2 | The reminder should work as a **voice assistant**, telling the user orally to take the medicine. | Text-to-speech reminder in the senior's language (ar / fr), naming the medicine and dose. |
| R3 | The reminder must **repeat periodically** until the intake is recorded. | Progressive repetition (configurable interval, bounded count) then **escalation to the caregiver**. |
| R4 | **Double-intake risk (Alzheimer):** the person hears the reminder, takes the pill without recording it, hears it again and takes it again. | **Double-dose guard**: cognitive-safety mode, "already taken" lock, minimum interval between doses, immediate caregiver alert on abnormal double confirmation, and *question-style* repeat reminders ("Have you already taken…?") instead of *order-style* ones. |

---

## 8. Stakeholders

| Stakeholder | Interest | Role |
|---|---|---|
| CMR beneficiaries (seniors) | Safety, autonomy, dignity | End users, test panels |
| Families / caregivers | Peace of mind | End users |
| CMR Open Lab | Innovation, client-centricity | Sponsor, product owner |
| CMR DSI (IT) | Security, integration, run | Hosting, IAM, operations |
| CMR DPO / Legal | Law 09-08, CNDP | Privacy authority liaison |
| Treating physicians / pharmacists (future) | Better adherence | Prescription source (roadmap) |
| INPT · Soft Centre | Academic & technical supervision | Design authority |

---

## 9. Scope

### In scope — v1 (MVP for pilot)
- Senior and Caregiver spaces in one mobile app (Android first, iOS from the same codebase).
- Phone + one-time-code login for caregivers; **password-less device pairing** for seniors; autonomous senior sign-up.
- Treatment management (catalogue search, dosage, times, days, start/end, instructions, stock, minimum interval).
- Local, offline-reliable reminders with soothing intro, voice, repetition, snooze; one-tap confirmation.
- Double-dose guard and cognitive-safety mode.
- Server-side escalation: late → caregiver notified; missed → recorded and notified.
- Caregiver dashboard: today, week, history, alerts feed, live updates.
- Senior progress screen and family status, with consent-based sharing.
- Arabic (RTL) and French UI; voice in Arabic and French.
- Audit trail, consent records, Law 09-08 data-subject rights (export / deletion).

### Out of scope — v1 (see roadmap)
- e-Prescription integration, pharmacist portal, AMO/CNSS reimbursement data.
- Connected pill dispensers / IoT.
- Darija and Amazigh voice synthesis (text in Arabic/French only in v1).
- Ramadan mode (automatic shift to suhoor/iftar), hydration tracking, family-recorded voice messages.
- Web caregiver portal and CMR back-office analytics.

### Constraints & assumptions
- **Regulatory:** Law 09-08 on personal data protection (health data = sensitive data → CNDP authorisation, explicit consent); Law 05-20 on cybersecurity and DGSSI guidance for hosting/security of public-institution systems.
- **Hosting:** in Morocco (CMR datacentre or a sovereign Moroccan cloud).
- **Devices:** entry-level Android phones, sometimes shared; intermittent mobile data → offline-first is mandatory.
- **Literacy:** some seniors cannot read comfortably → voice + icons + colours, never text-only.
- **Time:** Morocco uses `Africa/Casablanca`. It was UTC+1 (UTC+0 during Ramadan) from 2018 until it returned to GMT on 2026-09-20 (tzdata 2026c). All scheduling uses IANA time zones and wall-clock slots, never fixed offsets, and the runtime's tz database is checked at startup (ADR-0009).

---

## 10. Success metrics

| Type | Metric | Pilot target |
|---|---|---|
| **North Star** | **On-time adherence rate** = doses confirmed within ±60 min of schedule / doses scheduled | ≥ 85 % at week 8 |
| Outcome | Missed-dose rate | ≤ 10 % |
| Safety | Double-dose incidents reaching the senior (confirmed by caregiver) | 0 |
| Safety | Median time from "late" to caregiver notification | ≤ 2 min |
| Engagement | Seniors with ≥ 1 confirmation/day, 4 weeks after onboarding | ≥ 80 % |
| Caregiver value | Caregivers reporting reduced anxiety (survey, 5-pt Likert ≥ 4) | ≥ 70 % |
| Reliability | Reminder fired within 60 s of schedule (device telemetry) | ≥ 99 % |
| Accessibility | Senior completes "confirm a dose" unaided at first try (usability test) | ≥ 90 % |

---

## 11. Business case (pilot hypotheses — to be validated)

> The figures below are **planning assumptions** for sizing and prioritisation, not measured results.

- **Addressable base:** ~1.0 M CMR pensioners. Assume 35 % are on chronic polypharmacy and own a smartphone or have a family member who can install it → ~350 k potential seniors.
- **Adoption scenarios (3 years):** 5 % (conservative, ~17 k seniors) · 15 % (base, ~52 k) · 30 % (ambitious, ~105 k).
- **Value levers:** fewer avoidable complications and emergency visits from non-adherence; stronger CMR brand and client-centric positioning; a reusable platform (consent, caregiver links, notifications) for future Silver Economy services (appointments, pension events, wellbeing).
- **Cost drivers:** hosting (small — the workload is light, see architecture capacity plan), SMS one-time codes, support, store distribution, maintenance team (~4 FTE).
- **Pilot plan:** 200 seniors + their caregivers from the CMR reception-centre panel for 8 weeks; A/B on reminder strategy (voice vs. no voice) to measure the effect on on-time adherence.
