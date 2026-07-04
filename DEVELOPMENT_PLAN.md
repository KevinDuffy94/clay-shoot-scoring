# Clay Shoot Scoring — Development Plan

_Last updated: 2026-07-04_

## 0. Summary

A web application for running clay target shooting competitions: creating events, registering shooters/teams, tracking payments, entering stand-by-stand scores (with near-real-time sync), and generating leaderboards. MVP targets **English Sporting** for individual clubs (dozens–100 shooters/event), with an architecture designed to extend to **Skeet** and **Compak Sporting**, and to scale to multiple regional events with hundreds of concurrent users, without major refactoring.

---

## 1. High-Level Architecture

```
                          ┌─────────────────────────────┐
                          │        Browser Clients       │
                          │  (Admin console / Shooter UI)│
                          └───────────────┬───────────────┘
                                          │ HTTPS
                                          ▼
                     ┌────────────────────────────────────┐
                     │        Next.js App (Vercel)         │
                     │  ┌────────────┐   ┌───────────────┐ │
                     │  │  App Router │   │ API Routes /  │ │
                     │  │  (React UI) │   │ Route Handlers│ │
                     │  └────────────┘   └───────┬───────┘ │
                     │  Auth (NextAuth) ─────────┘         │
                     └───────────────┬──────────────────────┘
                                     │ Prisma (typed SQL)
                                     ▼
                     ┌────────────────────────────────────┐
                     │     Postgres (Neon via Vercel /     │
                     │           Vercel Postgres)           │
                     └────────────────────────────────────┘

Client score sync: short-interval polling (2–5s) of a lightweight
"leaderboard/scores changed since <timestamp>" endpoint. Designed so
polling can be swapped for Supabase Realtime / Pusher later behind
the same API contract, with no schema changes.
```

**Key architectural principles:**
- **Monolith-first**: single Next.js app (UI + API) deployed to Vercel — no separate backend service to operate for MVP.
- **Config-driven scoring**: shoot-type rules (stands, targets/stand, totals) live as data (`Discipline`/`CompetitionFormat` config), not code branches — new disciplines = new config rows, not new tables/endpoints.
- **Stateless API layer**: all API routes are stateless/serverless-friendly (Vercel functions), state lives in Postgres — horizontally scalable by default.
- **Optimistic UI + polling reconciliation**: score entry updates local state immediately, background poll reconciles with server truth; acceptable given few-seconds latency tolerance.
- **Multi-tenancy ready**: every table scoped by `clubId`/`eventId` from day one, even though MVP UI may only expose a single club, so growth to multiple clubs/regions needs no data-model migration.

---

## 2. Technology Stack

| Layer | Choice | Rationale |
|---|---|---|
| Framework | **Next.js (App Router, TypeScript)** | Full-stack React, first-class Vercel support, API routes co-located with UI, huge ecosystem. |
| Hosting | **Vercel** | Required target; zero-config CI/CD from git, serverless functions, edge network for leaderboard reads. |
| Database | **Postgres** (Vercel Postgres / Neon) | Relational integrity fits competitions/teams/scores well; Neon's serverless Postgres scales connections well for Vercel's serverless functions. |
| ORM | **Prisma** | Type-safe schema + migrations; schema.prisma doubles as living documentation of the data model. |
| Auth | **NextAuth.js (Auth.js)** | Built for Next.js, supports email/password + OAuth later, session handling via JWT or DB sessions. |
| Styling/UI | **Tailwind CSS + shadcn/ui** | Fast to build accessible, consistent components (tables, forms, leaderboards) without a heavy design system. |
| Data fetching | **TanStack Query (React Query)** | Handles polling intervals, caching, optimistic updates for score entry out of the box. |
| Validation | **Zod** | Shared client/server validation schemas for score entry, competition config forms. |
| Testing | **Vitest + React Testing Library**, **Playwright** (e2e for score entry flow) | Standard, fast, works well in Vercel CI. |
| Deployment/CI | **Vercel Git integration + GitHub Actions** (lint/typecheck/test on PR) | Preview deployments per PR; Actions gate merges on quality checks. |

**Rejected/deferred:**
- Realtime pub/sub (Supabase Realtime, Pusher, Ably) — deferred; polling suffices given latency tolerance; can be added later behind the same score-fetch API.
- Stripe payment processing — deferred to post-MVP; MVP uses manual payment status tracking.
- Separate backend/microservices — unnecessary at this scale; revisit only if a single Next.js app becomes a bottleneck.

---

## 3. Database Schema

All entities are scoped for multi-club/multi-region growth (`Club` is the tenant boundary). Scoring is generic/config-driven to support English Sporting now and Skeet/Compak later.

```
Club
 ├── id, name, region, createdAt
 └── has many: Users, Competitions, Teams

User
 ├── id, clubId (nullable for super-admin), name, email, passwordHash
 ├── role: ENUM('ADMIN', 'SHOOTER')       -- MVP roles only
 └── has many: Registrations, ScoreEntries(as scorer), TeamMemberships

Discipline                          -- e.g. "English Sporting", "Skeet", "Compak Sporting"
 ├── id, name, code (slug), description
 └── has many: CompetitionFormats

CompetitionFormat                   -- reusable config preset per discipline
 ├── id, disciplineId, name           -- e.g. "100-bird, 15 stands, 6-8/stand"
 ├── totalTargets (50|100|120|custom)
 ├── standCount
 ├── defaultTargetsPerStand (fallback if uniform)
 └── has many: FormatStands (if per-stand target counts vary)

FormatStand                         -- optional: per-stand target override
 ├── id, competitionFormatId
 ├── standNumber, targetCount

Competition                          -- a single event/shoot
 ├── id, clubId, name, disciplineId, competitionFormatId
 ├── date, location, status: ENUM('DRAFT','OPEN','IN_PROGRESS','CLOSED')
 ├── entryFeeCents, currency
 ├── teamScoringEnabled (bool)
 ├── teamMinCountingScores (int, nullable)   -- e.g. best 5 of 6
 └── has many: Categories, Stands, Registrations, Teams

Category                             -- e.g. "Ladies", "Junior", "Veteran", "AA/A/B/C class"
 ├── id, competitionId, name, sortOrder

Stand                                -- concrete stand instance for THIS competition
 ├── id, competitionId, standNumber, targetCount, name (optional, e.g. "Tower")

Registration                         -- a shooter entered into a competition
 ├── id, competitionId, userId, categoryId
 ├── paymentStatus: ENUM('UNPAID','PAID','OWING','WAIVED')
 ├── paymentNote, registeredAt
 └── unique(competitionId, userId)

Team
 ├── id, competitionId, name
 ├── minCountingScores (override of competition default, nullable)
 └── has many: TeamMemberships

TeamMembership
 ├── id, teamId, registrationId
 └── unique(teamId, registrationId)

ScoreEntry                           -- one shooter's result for one stand
 ├── id, competitionId, registrationId, standId
 ├── hits (int), targetCount (denormalized snapshot from Stand)
 ├── enteredByUserId, enteredAt, updatedAt
 ├── source: ENUM('SCOREKEEPER','ADMIN_OVERRIDE')  -- audit trail
 └── unique(registrationId, standId)

-- Derived/computed (via query or materialized view, not stored source-of-truth):
-- Individual total = SUM(hits) across ScoreEntry for a registration
-- Team total = SUM of best-N counting individual totals per team, N = minCountingScores
```

**Indexing notes:** composite index on `(competitionId, categoryId)` for leaderboard queries; `(competitionId, updatedAt)` on `ScoreEntry` to support the polling "changes since" endpoint efficiently.

**Extensibility check:** adding Skeet = new `Discipline` row + `CompetitionFormat`(s) + `Stand` config; no schema or table changes required. Team scoring rule (`minCountingScores`) is per-competition/per-team data, not code.

---

## 4. Feature Prioritization / MVP Scope

**MVP (must-have, English Sporting, Admin + Shooter roles):**
1. Admin auth (login) + basic shooter self-registration/login
2. Admin: create competition (discipline preset = English Sporting, stands/targets, categories)
3. Admin: register shooters into competition + category, mark payment status
4. Admin: create teams, assign shooters, set counting-score rule
5. Score entry (by Admin) per shooter per stand, with edit/correction support
6. Individual leaderboard (overall + per category), auto-recalculated from scores
7. Team leaderboard (best-N-of-M aggregation)
8. Polling-based "live" leaderboard/score view (2–5s refresh)
9. Shooter view: own scores + event leaderboard (read-only)

**Fast-follow (post-MVP, not blocking launch):**
- Scorekeeper role + distributed tablet score entry with per-squad assignment
- Skeet / Compak Sporting discipline presets
- Stripe payment integration
- Realtime (Supabase Realtime/Pusher) replacing polling
- Multi-club/region dashboards, super-admin console
- Score entry offline support (PWA) for poor-connectivity ranges
- CSV/PDF export of results, historical shooter stats across events

**Explicitly out of scope for MVP:** online payments, real-time push, scorekeeper role, non-English-Sporting disciplines (schema supports them, UI/presets don't ship them yet).

---

## 5. User Roles and Access Control

MVP has exactly two roles, enforced at the API layer (middleware) and mirrored in UI route guards:

| Role | Permissions |
|---|---|
| **ADMIN** | Full CRUD on competitions, categories, stands, registrations, teams, payment status, all score entries (enter + correct, with audit via `source`/`enteredByUserId`). Scoped to their own club's competitions (club-scoped admin) — a `superAdmin` flag reserved for future cross-club management, not exposed in MVP UI. |
| **SHOOTER** | Register/withdraw self from open competitions, view own registrations/payment status (read-only), view own scores, view any public leaderboard. Cannot view other shooters' non-aggregated data beyond what's on the public leaderboard. |
| **Public/anonymous** | Read-only leaderboard view for published/in-progress competitions (no auth) — supports spectators. |

**Enforcement:** NextAuth session + role check in a shared `requireRole()` helper used by every route handler; row-level ownership checks (e.g., `registration.userId === session.userId`) for shooter-scoped reads/writes; club-scoping filter applied server-side on every Admin query (`where: { clubId: session.user.clubId }`) to prevent cross-club data leaks even pre-multi-club UI.

---

## 6. API Endpoints (MVP)

All under `/api/`, REST-style JSON, Zod-validated payloads.

```
Auth
  POST   /api/auth/register              shooter self-registration (account)
  POST/GET ... NextAuth routes            /api/auth/[...nextauth]

Clubs (internal/admin scaffolding, minimal in MVP)
  GET    /api/clubs/me

Disciplines & Formats
  GET    /api/disciplines
  GET    /api/disciplines/:id/formats

Competitions
  GET    /api/competitions                       list (filter: status, club)
  POST   /api/competitions                        create (admin)
  GET    /api/competitions/:id                    detail incl. stands/categories
  PATCH  /api/competitions/:id                    update (admin)
  DELETE /api/competitions/:id                    (admin, draft only)

Categories
  GET    /api/competitions/:id/categories
  POST   /api/competitions/:id/categories         (admin)
  PATCH  /api/categories/:id
  DELETE /api/categories/:id

Stands
  GET    /api/competitions/:id/stands
  POST   /api/competitions/:id/stands             (admin, bulk create)
  PATCH  /api/stands/:id

Registrations
  GET    /api/competitions/:id/registrations      (admin: all; shooter: own)
  POST   /api/competitions/:id/registrations      shooter registers, or admin registers shooter
  PATCH  /api/registrations/:id                    update category/payment status (admin)
  DELETE /api/registrations/:id                    withdraw

Teams
  GET    /api/competitions/:id/teams
  POST   /api/competitions/:id/teams              (admin)
  PATCH  /api/teams/:id                            rename, set minCountingScores
  DELETE /api/teams/:id
  POST   /api/teams/:id/members                    add registration to team
  DELETE /api/teams/:id/members/:registrationId

Scores
  GET    /api/competitions/:id/scores              all entries (optionally ?since=timestamp for polling)
  POST   /api/registrations/:id/scores             submit/upsert score for a stand
  PATCH  /api/scores/:id                            correct a score (admin, logs source=ADMIN_OVERRIDE)

Leaderboards
  GET    /api/competitions/:id/leaderboard/individual   ?categoryId=
  GET    /api/competitions/:id/leaderboard/team
```

**Polling contract:** `GET /api/competitions/:id/scores?since=<ISO timestamp>` returns only changed `ScoreEntry` rows since that time, keeping polling payloads small at scale.

---

## 7. Frontend Directory Structure

```
src/
├── app/
│   ├── (public)/
│   │   ├── page.tsx                       landing / competitions list
│   │   └── competitions/[id]/leaderboard/ public read-only leaderboard
│   ├── (auth)/
│   │   ├── login/page.tsx
│   │   └── register/page.tsx
│   ├── (shooter)/
│   │   ├── dashboard/page.tsx             my registrations, my scores
│   │   └── competitions/[id]/page.tsx     register / view own scores
│   ├── (admin)/
│   │   ├── competitions/page.tsx          list/create
│   │   ├── competitions/[id]/
│   │   │   ├── setup/page.tsx             stands, categories, format
│   │   │   ├── registrations/page.tsx     roster + payment status
│   │   │   ├── teams/page.tsx             team builder
│   │   │   ├── scoring/page.tsx           stand-by-stand entry grid
│   │   │   └── leaderboard/page.tsx       admin leaderboard view
│   ├── api/                               route handlers (mirrors §6)
│   └── layout.tsx
├── components/
│   ├── ui/                                shadcn primitives (button, table, dialog, form)
│   ├── scoring/ScoreGrid.tsx              stand x shooter entry grid, optimistic updates
│   ├── leaderboard/LeaderboardTable.tsx    individual + team variants
│   ├── competitions/CompetitionForm.tsx
│   └── teams/TeamBuilder.tsx
├── lib/
│   ├── prisma.ts                          Prisma client singleton
│   ├── auth.ts                            NextAuth config, requireRole()
│   ├── scoring/                           pure functions: computeIndividualTotal,
│   │                                        computeTeamTotal(best-N-of-M), etc. — unit-tested
│   └── validation/                        Zod schemas shared client/server
├── hooks/
│   ├── useScorePolling.ts                 TanStack Query polling hook
│   └── useLeaderboard.ts
└── types/                                 shared TS types generated/derived from Prisma
```

Pure scoring-calculation logic lives in `lib/scoring/` decoupled from UI/API so it's independently unit-tested and reusable when new disciplines are added.

---

## 8. Development Phases and Milestones

**Phase 0 — Project Setup (0.5–1 wk)**
- Initialize Next.js + TS + Tailwind + shadcn, Prisma + Postgres connection, NextAuth skeleton, CI (lint/typecheck/test), Vercel project linked with preview deployments.

**Phase 1 — Core Data Model & Auth (1–1.5 wk)**
- Prisma schema for all entities in §3, migrations, seed script (sample club/discipline/format).
- Auth: admin + shooter login/register, role-gated middleware.

**Phase 2 — Competition & Roster Management (1.5–2 wk)**
- Admin: create competition (English Sporting preset), stands, categories.
- Registration flow (admin + self-serve), payment status management.
- Team creation + membership management with configurable counting-score rule.

**Phase 3 — Scoring Engine (1.5–2 wk)**
- Score entry grid (stand × shooter), upsert API, admin correction/override with audit trail.
- Pure scoring calculation functions + unit tests (individual totals, best-N team totals).
- Polling hook (`useScorePolling`) wired to `?since=` endpoint.

**Phase 4 — Leaderboards (1 wk)**
- Individual leaderboard (overall + per category), team leaderboard, public read-only view.
- Performance pass: indexes, query tuning for the `since` endpoint at ~100 shooters × ~15 stands.

**Phase 5 — Polish, Testing, Hardening (1–1.5 wk)**
- Playwright e2e: full flow (create competition → register → score → leaderboard).
- Accessibility pass, empty/error states, responsive/tablet layout for scoring grid.
- Load-test the polling endpoint at target scale (100 concurrent shooters).

**Phase 6 — MVP Launch**
- Deploy to Vercel production, real club pilot event, gather feedback.

**Post-MVP roadmap (indicative order):** Scorekeeper role + distributed entry → Skeet/Compak presets → Stripe payments → Realtime sync → Multi-club/region admin.

---

## 9. Technical Decisions and Rationale

| Decision | Rationale |
|---|---|
| Single Next.js monolith on Vercel | Matches deployment target, minimizes ops overhead, sufficient for stated scale (hundreds of concurrent users). |
| Postgres + Prisma | Relational model fits competitions/teams/scores naturally; Prisma gives type safety and easy migrations as schema evolves. |
| Config-driven `Discipline`/`CompetitionFormat` instead of per-format tables | Directly satisfies the requirement to add Skeet/Compak later "without major refactoring" — new formats are data, not schema/code changes. |
| Polling over realtime pub/sub for MVP | User-confirmed few-seconds latency is acceptable; avoids extra vendor/infra; `since`-based endpoint keeps it efficient; swappable later without API contract changes. |
| Two roles (Admin/Shooter) only for MVP | Keeps auth/authorization simple; Scorekeeper role deferred until distributed tablet entry is actually built, avoiding speculative complexity. |
| Manual payment tracking (no Stripe in MVP) | Matches explicit requirement; avoids PCI/compliance surface area until it's actually needed. |
| Club-scoped data model from day one (even with single-club MVP UI) | Avoids a painful multi-tenancy retrofit; cost is negligible (one extra FK/filter), benefit is large for the stated growth goal. |
| Pure functions for scoring math, isolated from API/UI | Enables fast unit testing of tricky logic (best-N-of-M team scoring) independent of framework, and reuse across disciplines. |
| Zod schemas shared client/server | Single source of truth for validation, reduces duplication/drift between form validation and API validation. |

---

## 10. Vercel Deployment Strategy

- **Environments:** `main` branch → Production; all other branches/PRs → automatic Preview Deployments (Vercel default). Use Preview URLs for manual QA before merge.
- **Database:** Vercel Postgres (Neon-backed) — one production database; use branch-specific databases or a shared dev database with clear seed/reset scripts for previews (avoid preview deployments mutating production data).
- **Environment variables:** `DATABASE_URL`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL` managed per-environment in Vercel project settings (Production/Preview/Development).
- **Migrations:** Prisma Migrate run as part of the build step (`prisma migrate deploy`) or via a manual/CI-gated step before production deploys, to avoid concurrent migration races on serverless cold starts.
- **CI gating:** GitHub Actions run lint, typecheck, unit tests (Vitest) and Playwright e2e on PRs; Vercel deployment itself acts as the build/deploy gate (build fails → deployment blocked).
- **Serverless considerations:** Prisma client instantiated as a singleton with connection pooling (Neon's pooler / `pgbouncer` mode) to avoid exhausting Postgres connections under many concurrent serverless function invocations — important given the "hundreds of concurrent users" growth target.
- **Observability:** Vercel Analytics + Logs for MVP; revisit dedicated APM (e.g., Sentry) once real usage data justifies it.
- **Scaling path:** if polling load becomes significant at larger scale, introduce Supabase Realtime/Pusher behind the existing `/scores` API without changing the DB schema or client component contracts.

---

## Open Items for Future Iteration
- Exact UI/UX for the tablet-friendly scoring grid (deferred to Phase 3 detailed design).
- Category assignment rules (manual vs. auto by handicap/class) — manual for MVP.
- Whether shooters need self-registration accounts at all for MVP vs. admin pre-creating shooter records — current plan assumes both are supported.
