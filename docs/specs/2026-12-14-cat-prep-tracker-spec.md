# Spec: CAT prep tracker

Date: 2026-12-14 · Source: [brainstorm](../brainstorms/2026-12-14-cat-prep-tracker-brainstorm.md) · Next: `/bstack:plan docs/specs/2026-12-14-cat-prep-tracker-spec.md`

## Goal

A personal, installable web app for one person preparing for CAT 2027. It holds the syllabus, generates a week-by-week plan from my availability, records every study session and mock, scores each week against the previous week on a fair "pace to date" basis, and reminds me to keep going.

**This is done when:** I can open the app on my phone or laptop, log a session in under 10 seconds, see on any day of the week whether I'm ahead of or behind last week at the same point, see my plan re-spread automatically when I fall behind, and receive reminders for my study slots and deadlines on my phone.

## Approach

Approach 3 from the brainstorm: a local-first progressive web app (PWA), delivered in two phases.

- **Phase 1 (wedge):** everything runs on the device. Data is stored locally, works offline, and can be backed up and restored as a JSON file. Reminders come from a calendar (`.ics`) export plus in-app banners.
- **Phase 2:** adds sign-in for one user, sync between phone and laptop through a hosted database owned by me (Supabase), and Web Push notifications driven by scheduled jobs. **ADR needed** (introduces an external backend and a push channel).

Phase 1 behavior must not change when Phase 2 is added; Phase 2 only adds sync and push.

## Constraints

| # | Constraint |
|---|---|
| C1 | Single user. No other people, roles, sharing, or leaderboards. |
| C2 | Mobile-first: fully usable at 360 px width, one-handed; also works on laptop browsers (Chrome, Safari, Edge, latest 2 versions). |
| C3 | Installable to the home screen; served over HTTPS; core screens work offline after first load. |
| C4 | Logging a session with default values takes at most 4 taps and under 10 seconds. |
| C5 | First meaningful screen in under 2 s on a mid-range phone on 4G; any interaction responds in under 100 ms. |
| C6 | Phase 1: no data leaves the device except files I explicitly export. Phase 2: data goes only to my own backend project. No third-party analytics or trackers. |
| C7 | All "days" use the device's local time zone. A day runs 00:00 to 23:59 local. The study week runs **Monday to Sunday**. |
| C8 | Every record carries a stable unique id, `created_at`, `updated_at`, and a soft-delete flag, so Phase 2 sync needs no data migration. |
| C9 | Exam pattern, syllabus, topic estimates, and phase dates are editable data, not hard-coded rules. |
| C10 | Every notification and banner states a concrete number (minutes, topics, days, %). No generic "Keep going!" messages. |
| C11 | At most 2 push notifications per day; none during quiet hours (default 22:30 to 07:30). |

## Domain terms

- **Section:** `VARC`, `DILR`, `QA`. Plus a pseudo-section `Revision` for planning only.
- **Topic:** a syllabus item belonging to one section and one group (e.g. QA › Arithmetic › Percentages).
- **Stage:** a topic's progress level: `Not started` → `Learned` → `Practised` → `Tested` → `Revised` → `Mastered` (ordered 0 to 5).
- **Stage move:** a change of a topic's stage. Forward moves count +1 per level gained, backward moves count -1 per level lost.
- **Session:** one logged block of study.
- **Mock:** one full-length or sectional mock test result.
- **Phase:** a date range of the plan with its own weekly template and target stage.
- **Deadline:** a dated goal (phase deadlines, exam day, or custom).
- **Pace to date:** for day *d* of a week (Mon = 1 … Sun = 7), all measures counted from Monday through day *d* only.

## Behavior

Authorization for every behavior below: **Phase 1:** whoever holds the device; data is local to that browser profile. **Phase 2:** the signed-in owner only. Every read and write is restricted to rows whose owner equals the signed-in user, enforced by the database, not only the app. Unauthenticated requests are rejected and no data is returned.

### B1. First-run setup

- **Inputs:** exam date (default **Sun 28 Nov 2027**, placeholder until announced; must be at least 14 days after today), plan start date (default today, rounded to that week's Monday), weekday minutes (default 120, range 15 to 300), Saturday minutes and Sunday minutes (default 240 each, range 0 to 600), weekday study slot time (default 19:00), weekend study slot time (default 10:00).
- **Outputs:** settings saved; syllabus seeded (B2); plan generated (B3); phase deadlines created (B7). The user lands on Today.
- **Errors:** exam date in the past or under 14 days away → inline error, cannot continue. Total weekly minutes under 300 → warning "Plan will cover fewer topics than the syllabus needs" (can continue).
- Setup can be re-run from Settings. Re-running regenerates future weeks only (B3 rules); past sessions, progress, and mocks are never deleted.

### B2. Syllabus

- Seeded with the topic list in [Appendix A](#appendix-a-syllabus-seed), each topic at `Not started` with a default estimate (hours to reach `Practised`).
- **Change stage:** select any stage 0 to 5 for a topic. Records a stage-move event (topic, from, to, timestamp). Backward moves are allowed and recorded.
- **Add custom topic:** section (required), group (required, existing or new, 1 to 40 chars), name (required, 1 to 60 chars, unique within the section), estimate (0.5 to 40 h, default 4).
- **Rename / edit estimate / hide** any topic. Hidden topics leave the plan at next re-flow but keep their history.
- **Delete** allowed only for custom topics with no sessions; otherwise only hide.
- **Views:** per section, show % of topics at each stage and overall readiness = average stage ÷ 5, as a %.
- **Errors:** duplicate name → inline error. Estimate out of range → inline error.

### B3. Plan generation

- **Inputs:** settings (B1), visible topics with estimates, phase table, weekly templates.
- **Phases (default, editable dates):**

| Phase | From | To | Target stage for assigned topics |
|---|---|---|---|
| 1 Foundation | plan start | 30 Apr 2027 | Practised |
| 2 Practice | 1 May 2027 | 31 Aug 2027 | Tested |
| 3 Mock | 1 Sep 2027 | exam date − 1 day | Revised |

A week belongs to the phase that contains its Monday.

- **Weekly template, Phase 1 (at default minutes; scales proportionally when settings differ):**

| Day | QA | DILR | VARC | Revision |
|---|---|---|---|---|
| Mon, Wed, Fri | 95 | | 25 (2 RCs) | |
| Tue, Thu | | 95 | 25 (2 RCs) | |
| Sat | 120 | 60 | 60 | |
| Sun | | 60 | 60 | 120 |
| **Week** | 405 | 310 | 245 | 120 |

- **Phase 2:** same weekday pattern. Saturday becomes a sectional test + analysis (rotating VARC/DILR/QA); every second Saturday is a full mock (120 min) + analysis (120 min).
- **Phase 3:** weekdays become weak-topic drills (section chosen by lowest recent accuracy); every Saturday is a full mock + analysis; every second Sunday is a second full mock + analysis.
- **Topic assignment:** within each phase and section, topics are taken in syllabus order and packed into weeks until that section's weekly minutes are used. A topic may span weeks. VARC "Reading Comprehension" is a daily habit and is not packed. The week containing a topic's last chunk is that topic's **due week**.
- **Planned stage moves for a week** = number of topics due that week (in Phases 2 and 3: each due topic is one planned move to the phase's target stage).
- **Outputs:** for every week: phase, planned minutes per day per section, assigned topics with minutes, due topics, planned mock days.
- **Errors / edge cases:**
  - Topics don't all fit before the phase end → the overflow carries into the next phase's first weeks, and the phase deadline shows **At risk** with "N topics / H hours over capacity".
  - Sat/Sun minutes = 0 → that day has no plan and is skipped in templates; its minutes aren't redistributed.
  - Regeneration never alters weeks that have already ended.

### B4. Re-flow when behind (automatic)

- **Trigger:** the first app open on or after each Monday 00:00, and on demand ("Re-plan now").
- **Rule:** any topic assigned to an ended week that is below its target stage gets its remaining time = max(30 min, estimate − minutes already logged on that topic). It is re-packed into the current and following weeks of the **current phase**, ahead of not-yet-started topics, respecting each section's weekly minutes.
- **Phase deadlines never move automatically.** If re-flow pushes any topic past the phase end, the deadline turns **At risk** with the count of topics and hours that don't fit, and the Today screen shows that banner.
- **Outputs:** updated future weeks and a re-flow summary ("3 topics moved into this week and next").
- **Edge cases:** topic reached its target stage early → removed from remaining weeks, freeing capacity that pulls later topics forward. Re-flow running twice in a row with no new data → produces the same plan (idempotent).

### B5. Log a session

- **Inputs:**

| Field | Rule |
|---|---|
| date | default today; not in the future; not before plan start |
| section | required: VARC, DILR, QA |
| topic | optional; must belong to the section; defaults to today's first planned topic for that section |
| type | `Concept`, `Practice`, `Sectional`, `Revision`; default `Practice` |
| minutes | required, integer 5 to 600; quick picks 15, 30, 45, 60, 90 |
| questions attempted | integer 0 to 300, default 0 |
| questions correct | integer 0 to attempted, default 0 |
| note | optional, up to 500 chars |

- **Outputs:** session saved; Today, streak (B8), and weekly score (B9) update immediately; if the topic is at `Not started`, offer one-tap "Mark as Learned".
- **Edit / delete:** any session can be edited or soft-deleted; all scores and streaks for affected days and weeks recompute. Delete asks for confirmation and can be undone for 5 seconds.
- **Errors:** correct > attempted, future date, minutes out of range → inline error, not saved. Total logged minutes for one day would exceed 960 → rejected with "That's over 16 hours for one day".
- Multiple sessions per day are allowed.

### B6. Mocks

- **Inputs:** date (not future), name/provider (1 to 60 chars), kind (`Full` or `Sectional`), per section present: attempted, correct, wrong (correct + wrong ≤ attempted), score (−100 to 300); overall score; overall percentile (0 to 100, up to 2 decimals, optional); time-wasted note (optional).
- **Outputs:** mock saved; mock history list; section accuracy trend; best percentile tracked as a personal best (B10). A Full mock without percentile is accepted but doesn't count toward the Results component's percentile half.
- **Errors:** inconsistent counts or out-of-range values → inline error.

### B7. Deadlines

- **Seeded:** end of each phase (with its target, e.g. "All QA topics at Practised") and exam day.
- **Custom:** title (1 to 80 chars), date (today or later), optional linked topics and target stage.
- **Status, computed:** `Done` (all linked topics at target), `On track`, `At risk` (B3/B4 capacity rule, or for custom deadlines: remaining estimated hours of linked topics > planned minutes left in the relevant sections before the date), `Missed` (date passed, not done).
- **Edit / delete** custom deadlines; seeded phase deadlines can be re-dated only by editing phase dates.

### B8. Streak

- A day **qualifies** if logged minutes ≥ 60 (Mon to Fri) or ≥ 180 (Sat, Sun). Thresholds are settings.
- Each Monday-to-Sunday week has **1 rest token**. The first non-qualifying day in a week uses the token automatically: the streak is kept but doesn't grow that day. A second non-qualifying day in the same week resets the streak to 0.
- Today isn't judged until it ends; while today is not yet qualifying, Today shows "N min more keeps your streak".
- Editing or deleting past sessions recomputes the streak from history.
- **Outputs:** current streak, longest streak, token used/available this week.

### B9. Weekly score and comparison (pace to date)

For a week *W* evaluated through day *d*:

- **Effort E** = min(120, 100 × minutes logged Mon..d ÷ minutes planned Mon..d).
- **Coverage C** = min(120, 100 × net stage moves Mon..d ÷ planned stage moves to date), where planned to date = week's planned moves × (planned minutes Mon..d ÷ planned minutes for the week). Net stage moves never go below 0.
- **Results R** = accuracy % over sessions Mon..d with attempted > 0. If any Full mock with a percentile exists Mon..d, R = 0.5 × accuracy + 0.5 × average mock percentile.
- **Weights:** Phases 1 and 2: E 40%, C 30%, R 30%. Phase 3: E 30%, C 20%, R 50%.
- If a component has no basis (planned value is 0, or no attempts and no mocks), it's excluded and the remaining weights are scaled up to total 100%.
- **Score** = weighted sum, rounded to 1 decimal (0 to 120).
- **Comparison:** this week through today vs last week through the same weekday. Verdict: **Ahead** if difference ≥ +3, **Behind** if ≤ −3, else **Level**. Also shown side by side: minutes, net stage moves, questions attempted, accuracy, mocks taken.
- **Edge cases:** the first week of the plan has no comparison and shows "Baseline week". Last week with no data at all scores 0 (this week is Ahead with any activity). Days before the plan start count as unplanned and are excluded.
- **Weekly history:** a list and chart of every completed week's final score, so any two weeks can be compared ("Which week did I cover most?").

### B10. Personal bests

Tracked and announced when broken: highest weekly score, most minutes in a week, most net stage moves in a week, longest streak, best mock percentile, best section accuracy in a week (min. 30 questions attempted). Each shows the date set.

### B11. Today screen

Shows: days to exam; today's plan (sections, topics, minutes) with progress; streak and "minutes to keep it"; live verdict vs last week with the score difference; at most 3 banners chosen by priority: deadline At risk/≤ 7 days away → streak at risk → new personal best → re-flow summary → verdict message.

### B12. Calendar export (Phase 1 reminders)

- **Output:** an `.ics` file containing: a daily recurring study-slot event (weekday slot Mon to Fri, weekend slot Sat/Sun, duration = planned minutes, alert at start); an all-day event per deadline with alerts 3 days before and on the day; an event per planned mock day.
- Every event has a stable id, so re-importing after a plan change updates events instead of duplicating them (on calendars that honor ids).
- Settings shows "Plan changed since last export" when a re-export is needed.

### B13. Backup and restore (Phase 1)

- **Export:** a JSON file containing all settings, topics, progress events, sessions, mocks, deadlines, with a schema version and export timestamp.
- **Restore:** select a file → validated (schema version supported, all required fields present, values in range) → shows counts → on confirmation **replaces** all local data.
- **Errors:** invalid or newer-version file → rejected with the reason; nothing changes.
- Settings shows days since last backup; a banner appears if over 7 days (Phase 1 only).

### B14. Sign-in and sync (Phase 2)

- Sign-in by email magic link; one account. Any other email that signs up has no access to my data (separate owner).
- On first sign-in on a device with local data and an empty account: upload local data. Account has data and device has data: ask "Use account data" or "Upload this device's data" (replace the other side).
- Sync is automatic on open, on every change (debounced 2 s), and on reconnect. Offline changes queue and sync later.
- **Conflicts:** per record, the latest `updated_at` wins; soft deletes are records too.
- **Errors:** network failure → change stays queued, a small "Not synced" indicator shows; never blocks logging.

### B15. Push notifications (Phase 2)

- Opt-in per device. iPhone requires the app to be added to the Home Screen first; the app explains this when push isn't available.
- **Types (each can be turned off):**

| Type | When | Condition | Example |
|---|---|---|---|
| Daily nudge | 20:00 | today's minutes < day's streak threshold | "45 min more keeps your 12-day streak." |
| Weekly report | Sun 21:00 | always | "Week 6: score 87 vs 79. 3 more topics than Week 5." |
| Deadline alert | 09:00, 3 days before and on the day | deadline not Done | "4 Algebra topics left before 30 Apr." |
| Behind pace | Wed 20:00 | verdict is Behind | "You're 6 points behind last Wednesday: 1 DILR set closes it." |

- Respects C10 and C11. When the cap is reached, lower-priority types are dropped (order: deadline, daily nudge, weekly report, behind pace).
- **Errors:** expired push subscription → removed silently; the app asks to re-enable on next open.

## Acceptance criteria

| ID | Given | When | Then |
|---|---|---|---|
| A1 | fresh install | I complete setup with defaults | syllabus seeded, plan generated from this week's Monday, phase and exam deadlines exist, Today shown |
| A2 | setup | I enter an exam date 10 days away | inline error, can't continue |
| A3 | default settings | plan generated | each Phase 1 week plans 405 QA, 310 DILR, 245 VARC, 120 Revision minutes |
| A4 | Saturday minutes set to 0 | plan generated | Saturdays have no planned work; the Saturday streak threshold is unchanged (the rest token or a lower threshold in Settings covers it) |
| A5 | topics exceed Phase 1 capacity | plan generated | overflow appears in Phase 2's first weeks and the 30 Apr deadline is At risk with topic and hour counts |
| A6 | a topic due last week is still at Learned | first open on Monday | its remaining time is placed in this week before new topics; summary banner shown |
| A7 | re-flow just ran | re-flow runs again with no new data | plan is identical |
| A8 | re-flow pushes topics past phase end | re-flow completes | phase deadline unchanged and shows At risk |
| A9 | a planned topic reached its target early | re-flow runs | it's removed from future weeks and later topics move forward |
| A10 | today's plan has a QA topic | I log QA, 45 min with defaults | saved in ≤ 4 taps; topic defaults to that topic; score and streak update immediately |
| A11 | log form | correct > attempted | error shown, nothing saved |
| A12 | 900 min already logged today | I log 90 more | rejected with the 16-hour message |
| A13 | log form | I pick tomorrow's date | not allowed |
| A14 | a saved session | I delete it and tap Undo within 5 s | session restored, scores unchanged |
| A15 | a past session | I edit its minutes | that day's streak status and that week's score recompute |
| A16 | topic at Practised | I set it to Learned | backward move recorded; that week's net stage moves drop by 1 (not below 0) |
| A17 | custom topic with sessions | I try to delete it | only Hide is offered |
| A18 | Wednesday; this week 300 min logged of 360 planned Mon–Wed | score computed | E = 83.3, using Mon–Wed only for both this and last week |
| A19 | this week has no attempted questions and no mocks | score computed | R excluded; E and C weights rescale to 57.1% / 42.9% |
| A20 | Phase 3 week | score computed | weights are 30/20/50 |
| A21 | this score 85.0, last week same day 81.5 | Today opens | verdict Ahead (+3.5) |
| A22 | difference +2.9 | Today opens | verdict Level |
| A23 | first week of the plan | Today opens | "Baseline week", no verdict |
| A24 | full mock with percentile 88 and accuracy 70% this week | score computed | R = 79 |
| A25 | Tuesday 40 min (weekday, no token used this week) | day ends | token used, streak kept, not incremented |
| A26 | token already used this week | another day under threshold ends | streak resets to 0 |
| A27 | Saturday 150 min logged | day ends | Saturday doesn't qualify (needs 180) |
| A28 | today at 30 min, weekday | Today opens | "30 min more keeps your streak" |
| A29 | a week's minutes beat the previous best | week completes | "New personal best" banner with the old and new values |
| A30 | mock form | correct + wrong > attempted for a section | error, not saved |
| A31 | custom deadline with linked topics whose remaining hours exceed planned minutes before it | Today opens | deadline At risk, banner shown |
| A32 | deadline date passed, not done | Today opens | status Missed |
| A33 | plan exported to `.ics` and imported | I change weekday minutes and re-export | Settings flagged the change; re-imported events update by id, no duplicates |
| A34 | backup file from this app | I restore it on a new device | all counts match the source after confirming; scores identical |
| A35 | a file with a newer schema version | I restore it | rejected with reason; local data unchanged |
| A36 | last backup 8 days ago (Phase 1) | Today opens | backup reminder banner |
| A37 | app installed, airplane mode | I log a session and change a topic stage | both work and persist after restart |
| A38 | 360 px wide screen | I use every screen | no horizontal scroll, all controls reachable |
| A39 | (P2) my account and a second test account | the second account requests my sessions, topics, mocks, or deadlines by id | nothing returned; writes to my rows are rejected by the database |
| A40 | (P2) not signed in | any data request to the backend | rejected, no data |
| A41 | (P2) phone offline logs a session; laptop edits a different record | phone reconnects | both changes present on both devices |
| A42 | (P2) same session edited on both devices offline | both sync | the later `updated_at` wins on both |
| A43 | (P2) device with data, account with data | first sign-in | I'm asked which side to keep; nothing merges silently |
| A44 | (P2) 19:59 with 20 min logged on a weekday | 20:00 | daily nudge arrives with the exact minutes needed |
| A45 | (P2) 2 pushes already sent today | another push is due | it isn't sent |
| A46 | (P2) 23:00 | any push is due | it isn't sent (quiet hours) |
| A47 | (P2) iPhone, not installed to Home Screen | I open notification settings | explanation shown, no broken toggle |
| A48 | (P2) Sunday 21:00 | weekly report sent | message includes this week's and last week's scores |

## Out of scope

- Friends, groups, leaderboards, sharing, or multiple users.
- Question bank, practice questions, video lessons, or coaching content.
- AI-generated plans, explanations, or chat.
- Native iOS/Android apps or app-store release.
- Importing scores automatically from mock providers.
- Calendar two-way sync (export only).
- Percentile prediction from scores.
- Error log with tags, badges beyond personal bests, Pomodoro timer, dark mode (candidates for later).

## Open questions

| Priority | Question | Default if unanswered |
|---|---|---|
| NOW | Is Sunday 28 Nov 2027 fine as the placeholder exam date? | Yes; editable |
| NOW | Weekend minutes: is 240 per day (4 h) right? | 240 |
| WEEK-1 | Which mock series will I take? (affects mock form labels only) | Free-text provider |
| WEEK-1 | Are the default topic estimates in Appendix A realistic for me? | Use as given; edit per topic |
| WEEK-1 | Hosting: Netlify or Vercel? | Netlify |
| P2 | Supabase free-tier pause behaviour with daily cron: verify before relying on push. | Verify in Phase 2 |
| P2 | ADR for backend + push channel. | `/bstack:plan` drafts it |

## Appendix A: syllabus seed

Default estimate = hours to reach `Practised`.

| Section › Group | Topics | Estimate each |
|---|---|---|
| QA › Arithmetic | Percentages, Profit & Loss, SI & CI, Ratio & Proportion, Mixtures & Alligations, Averages, Time & Work, Time Speed Distance | 4 h |
| QA › Algebra | Linear equations, Quadratic equations, Inequalities, Functions & graphs, Logarithms, Progressions, Surds & indices | 4 h |
| QA › Number System | Divisibility, HCF & LCM, Remainders, Factors, Base systems, Unit digits | 4 h |
| QA › Geometry & Mensuration | Lines & angles, Triangles, Circles, Polygons, Coordinate geometry, Mensuration | 4 h |
| QA › Modern Math | Permutations & Combinations, Probability, Set theory, Sequences & series | 4 h |
| DILR › Data Interpretation | Tables, Bar/line/pie charts, Caselets, Mixed graphs | 6 h |
| DILR › Logical Reasoning | Linear & circular arrangements, Grouping & selection, Games & tournaments, Venn diagrams, Scheduling, Networks & routes, Puzzles, Cubes | 6 h |
| VARC › Reading | Reading Comprehension (daily habit, not packed), Reading speed | 4 h (speed only) |
| VARC › Verbal Ability | Para jumbles, Para summary, Odd sentence out, Sentence placement | 4 h |

Totals: QA 31 topics (124 h), DILR 12 topics (72 h), VARC 5 packed topics (20 h). Phase 1 capacity at defaults (20 weeks): QA 135 h, DILR 103 h, VARC 82 h (of which ~58 h is daily RC), Revision 40 h. All Phase 1 topics fit with a small buffer.

## Exam reference (editable data)

CAT 2025 pattern: VARC → DILR → QA in fixed order, 40 min each, 120 min total; about 68 questions (24 / 22 / 22; some sources report 20 DILR); +3 correct, −1 wrong MCQ, no negative marking on TITA.
