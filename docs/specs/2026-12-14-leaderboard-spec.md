# Leaderboard spec

## Goal

An optional, public leaderboard for all app users. Nothing is shared unless a signed-in user joins. People who never join see no change.

## Shared fields (and nothing else)

- Display name chosen by the user (never the email). 3 to 20 characters: letters, numbers, spaces, `.`, `-`, `_`; starts and ends with a letter or number. Unique ignoring case.
- This week's score and the week it belongs to (`week_start`).
- Overall score: mean of every completed week's score since plan start plus the current week's score, 1 dp. With no completed weeks it is the current week's score. `weeks_counted` is how many weeks went into it.
- Full mocks only: best score, latest score, best percentile (may be empty), number taken. Sectional mocks are ignored.

## Privacy

- Joining needs a Supabase account (sign in on Account). Not configured: "not set up". Signed out: "Sign in on Account to join".
- Table `public.leaderboard` has owner-only row security. Everyone signed in reads the board through the view `public.leaderboard_public`, which leaves out `owner_id` and adds `is_me`. Signed-out (anon) clients can read neither.
- The join card lists exactly what is and is not shared. Email, sessions, notes, topics and the plan are never sent.
- Opt-in state is stored on the device (Dexie meta `leaderboardJoined`, `leaderboardName`). Leaving deletes the server row and clears both.
- Deleting the account removes the row (cascade).

## Behaviour

- Join: upsert own row; a taken name shows "That name is taken, try another".
- Auto-publish while joined and signed in: on app open and when scores change, debounced about 3 seconds, silent on failure. If the row no longer exists on the server the device forgets the opt-in.
- Board tabs: This week (only rows whose `week_start` is the current week), Overall, Mocks (best mock score, people without a Full mock left out). Competition ranking: ties share a rank (1, 2, 2, 4). Top 20 shown; your own row is pinned below when you are outside it.

## Abuse and limits

- Scores are computed on the device, so they can be faked. Treat the board as a friendly challenge, not proof.
- Names get a format check (database and app) and a small app-side blocklist of impersonation words and obvious profanity. Look-alike digits are normalised. It is a light filter and will miss things.
- The owner removes a row in the SQL editor: `delete from public.leaderboard where display_name = '...';`
- Database CHECKs bound every number so a bad client cannot store absurd values.
- A user who signs out keeps their row until they sign in and leave, or an owner deletes it.

## Acceptance criteria

1. Without sync configured, the screen says it is not set up; signed out, it says "Sign in on Account to join" with a link to Account.
2. A signed-in user who has not joined sees what is shared and not shared, a live-validated name field and a "Join leaderboard" button. Invalid names cannot be submitted.
3. Joining writes one row for that user; a duplicate name (any case) is rejected with the friendly message.
4. Joined users see This week / Overall / Mocks tabs, their row highlighted with "You", a pinned row when outside the top 20, "Be the first on the board" when empty, the last updated time and a Refresh button.
5. "Leave leaderboard" asks for confirmation, then deletes the row.
6. Scores are republished automatically (debounced) while joined; no network calls to the leaderboard happen when not joined.
7. User B cannot read, update or delete user A's base-table row; the view never shows `owner_id`; `is_me` is true only for the caller's row; anon cannot read either object (see `supabase/tests/rls.test.ts`).
8. Out-of-range scores and bad names are rejected by the database.
9. `/leaderboard` has no horizontal scroll at 360px width.

## Out of scope

Friends or private groups, avatars, comments, reactions, notifications about rank, historical charts, per-section or per-topic stats, server-side score calculation or anti-cheat, automated moderation or reporting UI, name change after joining (leave and re-join), country or city filters.
