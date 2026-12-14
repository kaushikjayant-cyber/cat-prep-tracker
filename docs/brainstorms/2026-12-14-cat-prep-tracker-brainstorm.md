# Brainstorm: CAT prep tracker

Date: 2026-12-14 · Status: ready for `/bstack:spec`

## Problem

I'm preparing for CAT 2027 (expected late November 2027, about 49 weeks away). I can study up to 2 hours on weekdays, with longer sessions on weekends. I want one interactive app on my phone and laptop that:

1. holds the full CAT syllabus (VARC, DILR, QA) as a checklist I can work through,
2. turns my real availability into a personal week-by-week plan with deadlines,
3. records what I actually did (hours, topics, sets, mocks),
4. makes me compete with my past self ("did I cover more this week than last week?"), and
5. sends notifications that keep me motivated.

It is for me alone. No friends, accounts for others, or leaderboards for now.

## Premise Challenge

- **Right problem?** Yes, with one correction. The outcome I actually want is a higher mock percentile, then a higher CAT percentile. Hours and checked-off topics are inputs. The app has to put mock scores and sectional accuracy on the scoreboard, or it will reward busy work.
- **If we ship nothing?** I'd use a Google Sheet tracker (several free ones exist) plus a streak app. That covers the syllabus and logging, but gives no week-vs-week comparison and no smart reminders. The cost of shipping nothing is losing consistency, which is the main reason people under-perform their potential on CAT.
- **Existing code?** None. `/Users/user/Desktop/Tracker` is empty. Greenfield.

## Landscape

- **Exam facts (CAT 2025):** 3 sections in fixed order (VARC, DILR, QA), 40 minutes each, 120 minutes total. Most sources report 68 questions (24 VARC, 22 DILR, 22 QA), +3 per correct answer, -1 per wrong MCQ, no negative marking on TITA questions. The IIMs don't publish an official topic-level syllabus, so topic lists are coaching-institute consensus. ([Careers360 pattern](https://bschool.careers360.com/articles/cat-exam-pattern), [Careers360 CAT 2025 analysis](https://news.careers360.com/cat-2025-section-wise-analysis-shows-shift-in-difficulty-level-weightage-question-count-trends-outlined-varc-dilr-qa-pattern))
- **Existing tools:** CAT-specific planners exist ([Optima Learn](https://play.google.com/store/apps/details?id=com.optimalearn), [EduRev](https://edurev.in/subscription/46/CAT)), plus spreadsheet trackers and generic streak apps. None of them combine a personal syllabus plan with week-over-week self competition. A [Careers360 piece](https://bschool.careers360.com/articles/weekly-mba-performance-dashboard-cat-study-tracker-2026) recommends tracking only 6 to 8 weekly metrics (mock percentile, sectional accuracy, hours, revision, error log) and warns against tracking more.
- **Eureka 1 (differentiator):** compare **pace to date**, not raw totals. My schedule is weekend-heavy, so on Wednesday this week is always "behind" last week's full total. Compare "this week through Wednesday" with "last week through Wednesday". Otherwise every weekday notification says I'm losing, and the competition demotivates instead of motivating.
- **Eureka 2 (zero-infra reminders):** fixed reminders (daily study slot, mock days, phase deadlines) can be exported as a `.ics` calendar file. My phone's calendar then delivers them reliably with no server. Only *dynamic* messages ("you're 2 topics ahead of last week") need real push.
- **Trap to avoid:** web push on iPhone works only after the app is added to the Home Screen (iOS 16.4+). Android and desktop Chrome work from the browser.

### Syllabus seed (what the app ships with)

| Section | Topics |
|---|---|
| **QA: Arithmetic** | Percentages, Profit & Loss, SI & CI, Ratio & Proportion, Mixtures & Alligations, Averages, Time & Work, Time Speed Distance |
| **QA: Algebra** | Linear equations, Quadratic equations, Inequalities, Functions & graphs, Logarithms, Progressions (AP/GP), Surds & indices |
| **QA: Number System** | Divisibility, HCF/LCM, Remainders, Factors, Base systems, Unit digits |
| **QA: Geometry & Mensuration** | Lines & angles, Triangles, Circles, Polygons, Coordinate geometry, Mensuration (2D/3D) |
| **QA: Modern Math** | Permutations & Combinations, Probability, Set theory, Sequences & series |
| **DILR: Data Interpretation** | Tables, Bar/line/pie charts, Caselets, Mixed graphs |
| **DILR: Logical Reasoning** | Arrangements (linear/circular), Grouping & selection, Games & tournaments, Venn diagrams, Scheduling, Networks & routes, Puzzles, Cubes |
| **VARC: Reading** | Reading Comprehension (daily habit), Reading speed |
| **VARC: Verbal Ability** | Para jumbles, Para summary, Odd sentence out, Sentence placement |

Each topic moves through 5 stages: **Learned → Practised → Tested → Revised → Mastered** (the same stages the popular sheet trackers use).

### Personal plan seed (about 18 to 20 hours per week)

| Phase | Dates (approx.) | Focus | Deadline that matters |
|---|---|---|---|
| 1. Foundation | Dec 15 2026 to Apr 2027 (~18 wks) | Concepts for every QA topic, 1 DILR set/day, 2 RCs/day | All QA topics at "Practised" by Apr 30 |
| 2. Practice | May to Aug 2027 (~17 wks) | Sectional tests, error log, weak-topic loops, 1 mock every 2 weeks | All topics at "Tested" by Aug 31 |
| 3. Mock phase | Sep to Nov 2027 (~12 wks) | 1 to 2 full mocks/week, analysis, revision | 20+ mocks analysed before exam day |

Weekly template: weekdays alternate QA (Mon/Wed/Fri) and DILR (Tue/Thu), with 2 RCs every day (about 2 h). Saturday: long session (sectional or mock + analysis). Sunday: revision + weak topics + the weekly report. Exam date and hours are settings, so the plan regenerates if they change.

## Mode: FOCUSED

Solo use, scope as stated. Friend leaderboards, AI tutoring, and a question bank are out of scope for now (see LATER).

## Approaches

### Approach 1: Claude artifact app (hosted page + built-in database)

**Felt experience:** I open one link on my laptop or in the Claude app on my phone and see the same data on both, from day one. Tick a topic, log 90 minutes, and the weekly scoreboard updates. There are no real push notifications. I get motivational banners when I open the app, plus a downloadable `.ics` file that puts my study slots and deadlines in my phone calendar.

```
 Phone (Claude app/browser) ─┐
                             ├─► claude.ai artifact page (HTML/JS)
 Laptop (browser) ───────────┘          │
                                        ▼
                         artifact `db` capability (per-person rows)
                                        │
                     downloads capability ─► study-plan.ics ─► phone calendar alerts
```

- **Door:** two-way. The data is plain JSON rows, so it can be exported and moved to Approach 3 later.
- **Completeness: 7/10.** Sync is free; notifications are limited to calendar alerts and in-app messages.
- **Scope:** syllabus, plan generator, logging, weekly comparison, streaks, mocks, ICS export.
- **Effort:** 1 to 3 days; I can build and publish it in this workspace.
- **Risks:** tied to claude.ai (needs login, runs inside an iframe), no offline mode, no background push, limited control over the phone experience.
- **Compounds:** syllabus data, plan logic, scoring rules. **Thrown away if migrated:** the storage layer.

### Approach 2: Local-first installable web app (PWA, no backend)

**Felt experience:** a fast app I install on my phone's home screen; it works offline on the metro. Data lives on the device. The catch: phone and laptop each have their own copy, so I'd pick one primary device or move data by JSON export/import. Reminders come from the `.ics` file plus local notifications while the app is open.

```
 React + Vite PWA ──► IndexedDB (Dexie)  [on each device, separate]
        │                    ▲
        │       export/import JSON (manual sync)
        ▼
  .ics export ─► phone calendar alerts
  Service worker ─► offline cache
  Hosting: Netlify / GitHub Pages (free, static)
```

- **Door:** two-way. Adding a backend later is additive.
- **Completeness: 6/10.** Best offline experience, but the phone + laptop requirement is only half met.
- **Scope:** same features as Approach 1, plus offline use and install to home screen.
- **Effort:** 4 to 6 days.
- **Risks:** data loss if browser storage is cleared (iOS can evict storage of unused PWAs), manual sync friction, no dynamic push.
- **Compounds:** the whole front end carries into Approach 3 unchanged.

### Approach 3: PWA + small backend (Supabase) with real push notifications

**Felt experience:** same installable app, with data synced between phone and laptop automatically. At 8 pm, if I haven't logged anything, my phone buzzes: "45 min today keeps your 12-day streak alive." Sunday 9 pm: "Week 6 report: 3 topics more than Week 5, QA accuracy up 8%. New personal best." Three days before a phase deadline: "4 Algebra topics left before Apr 30."

```
 PWA (React + Dexie, local-first) ◄──sync──► Supabase Postgres (my rows, RLS)
        │                                         │
        │ subscribe (VAPID)                       │ pg_cron (8pm daily, Sun 9pm)
        ▼                                         ▼
  Browser push service ◄──── Web Push ──── Edge Function: compute pace,
  (phone + laptop)                          streak, deadlines → message
```

- **Door:** mostly two-way. Postgres plus a JSON export means no lock-in. The data model (sessions, topic stages, mocks) is the one-way door; get it right in the spec.
- **Completeness: 9/10.** Meets every stated need, including dynamic motivational push.
- **Scope:** Approach 2 plus auth (just me), sync, push subscription, scheduled jobs.
- **Effort:** 8 to 12 days of focused work, done in phases.
- **Risks:** more moving parts. iOS push requires Home Screen install. Free-tier Supabase pauses projects after about a week of inactivity, which daily use (and the cron job) should prevent, but verify. Push must not get spammy: max 2 per day.
- **Compounds:** everything. This is also the base for adding friends later if that ever changes.

## Trade-offs (matrix)

| | 1. Artifact | 2. Local PWA | 3. PWA + Supabase |
|---|---|---|---|
| Phone + laptop sync | ✅ built in | ❌ manual | ✅ automatic |
| Dynamic push ("beat last week") | ❌ | ❌ | ✅ |
| Fixed reminders (ICS) | ✅ | ✅ | ✅ |
| Offline | ❌ | ✅ | ✅ |
| Time to first use | 1 to 3 days | 4 to 6 days | ~2 weeks (wedge in ~5 days) |
| Ongoing cost | free | free | free tier |
| Ownership / portability | medium | high | high |
| Completeness | 7/10 | 6/10 | 9/10 |

## CEO Lenses

| Assumption | Lens | Verdict |
|---|---|---|
| "More topics covered than last week = progress" | **Proxy skepticism:** topics checked can be gamed by ticking easy ones. Score with weights: hours (effort), topic stage moves (coverage), sectional accuracy and mock percentile (outcome). Mock percentile is the headline once mocks start. | Confirm before planning |
| "Competing with my past self motivates me" | **Inversion:** fails when a bad week (illness, exams) breaks the streak and I quit. Add one "rest token" per week and compare pace to date, not partial vs full weeks. | Confirm before planning |
| "Notifications drive motivation" | **Inversion:** too many and I mute them all. Cap at 2/day, quiet hours, and every message names a concrete number. | Safe to assume, with the cap |
| "A fixed plan works for 11 months" | **Temporal depth:** I'll fall behind at some point. The plan must re-flow unfinished topics into the coming weeks automatically, not show a growing red backlog. | Confirm before planning |
| "Syllabus list is complete" | No official IIM syllabus exists; the list is editable data, not code. | Safe to assume |
| Highest leverage input | **Leverage:** the weekly report (one screen, Sunday) drives the whole competitive loop. A small effort here produces most of the motivation. Build it first and best. | n/a |

## Recommendation

**Chosen: Approach 3 (PWA + Supabase), built local-first in two phases.** It is the only option that meets all five needs, including motivational push on the phone. Building local-first means the first phase is Approach 2, so I'm using the app within a week, and the backend is added on top without rewrites.

**Wedge (ship first, about 5 days):** laptop + phone web app with
1. the syllabus checklist with 5 stages,
2. the generated weekly plan (from exam date + weekday/weekend hours),
3. a 10-second "log session" flow (section, topic, minutes, questions attempted/correct),
4. the **Sunday weekly scoreboard**: this week vs last week, pace to date, personal bests, streak,
5. an `.ics` export so study slots and deadlines show up in my phone calendar today.

Phase 2 (week 2): Supabase sync + login, Web Push, the 8 pm nudge, the Sunday report push, and deadline alerts.

**If I want it in my hands today instead:** Approach 1 can be published in this workspace in an afternoon as a working prototype to try the scoring and plan before investing in Approach 3.

**Non-obvious trade-off:** the comparison metric is the product. A naive "this week vs last week" total makes a weekend-heavy schedule look like failure from Monday to Friday, and the notifications would actively demotivate. Comparing pace to date (same weekday cut-off) and weighting outcomes (accuracy, mock percentile) over activity (minutes, ticks) costs a bit more logic but decides whether the app helps or hurts.

## Open Questions

- **NOW (foundation)**
  - Data model: `topics`, `topic_progress(stage, updated_at)`, `sessions(date, section, topic, minutes, attempted, correct)`, `mocks(date, provider, section scores, percentile)`, `plan_weeks`, `settings(exam_date, weekday_hours, weekend_hours)`. Lock this in `/bstack:spec`.
  - Weekly score formula and weights (effort vs coverage vs outcome). Confirm.
  - Week boundary: Monday to Sunday? Confirm.
  - Exam date placeholder: Sun 28 Nov 2027 until IIM announces (usually around late July/August).
  - Stack: React + Vite + TypeScript + Dexie + Tailwind; Supabase in phase 2.
- **WEEK-1 (core)**
  - Plan re-flow rule when I fall behind.
  - Streak rules: weekday goal (e.g. 60 min), weekend goal (e.g. 3 h), 1 rest token/week.
  - Which mock series I'll take (for score fields and percentile mapping).
  - Hosting: Netlify or Vercel (free, HTTPS needed for PWA and push).
- **LATER (polish)**
  - Badges and milestones (first mock, 30-day streak, all QA Arithmetic mastered).
  - Error log with tags (concept, silly mistake, time pressure).
  - Charts: hours per week, accuracy trend per section, mock percentile line.
  - Dark mode, Pomodoro timer inside "log session".
  - Out of scope for now: friend leaderboards, AI-generated questions, coaching content.

## Reviewer concerns

- CAT 2027 date and pattern aren't announced; DILR question count varies across sources (20 vs 22). Keep both as settings.
- Supabase free-tier pause behaviour and iOS push reliability should be checked hands-on in phase 2 before relying on them.
