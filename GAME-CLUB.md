# Game club — stage 1

This is an isolated development branch. Do not merge or deploy until the SQL
migration and a real two-account test have been reviewed. It introduces no
separate identity provider, accounts or Google OAuth redirect.

## What is implemented

- Standalone Ukrainian/English games page linked from desktop/mobile home and chat.
- Existing Supabase session and approved profile, with explicit opt-in to a
  separate public representation setting (nickname and one of the existing 17
  village IDs). Residence/email are never returned by game RPCs.
- Three optional difficulty levels for the daily number sequence: easy (6+),
  medium (10+), hard (14+). Ages are non-binding guidance, not age collection,
  restrictions or a separate account. All levels share three attempts per Kyiv
  day and at most one point per account/day, so switching cannot multiply points.
  The server validates the selected difficulty and answer and retains difficulty
  with the awarded result. Browsers cannot write raw results or change scores.
- Touch-first mobile/tablet design: large controls, compact account settings,
  direct links to game and rankings, responsive ranking rows without horizontal
  scrolling on small phones; keyboard and zoom remain supported. Mobile and
  tablet layouts should be checked on real devices before launch.
- Future games should also offer optional skill levels, appropriate difficulty
  descriptions and accessible controls. For online chess/checkers, prefer
  skill-based matchmaking rather than requiring children's ages.
- Separate player and village rankings, daily/weekly/monthly/yearly/all-time.
  Each can show overall or one difficulty (easy, medium, hard), using one
  shared level selector and an independent period selector. A result contributes
  to its completed difficulty and to overall exactly once; overall re-aggregates
  actual awards, never adds ranking positions. Age suggestions do not segment
  members by their real age. Ties share ranks. Village totals, number of scoring
  players and average for the selected category are displayed. Player table
  shows top 100, plus own rank.
- First scored point locks represented village; later withdrawal hides the
  player and their village contribution, while retaining award history.
  These policies are proposed stage-one defaults and can be revisited before launch.
- This is casual entertainment, not a tamper-proof tournament. A simple
  sequence is easy to solve, and multiple independently verified accounts
  cannot be exhaustively detected. Do not use these scores for prizes.
- Online matches, chess, checkers, crosswords, puzzles and other games are future work.

## Before release

1. Confirm a backup/snapshot and a test environment for the existing Supabase
   database. Verify the current community migrations and schema there.
2. Apply `supabase/migrations/20261231140000_game_club.sql` in the test project
   as the migration/admin role. It is a transaction and must be applied only once.
   Use a separate test config rather than production data.
3. Serve the test branch over HTTP(S). The same origin is required for sharing
   the auth session; a different preview origin will require sign-in on that
   origin (Google redirect allowlist may require adjustment in the test project).
4. Verify:
   - Signed-out, unapproved, and suspended users cannot access the club RPCs.
   - Sign in once in chat, visit game club, and confirm the existing display
     name and empty represented-village selection. No automatic publishing.
   - Join as two test accounts in different villages. Submit wrong answers;
     verify three-attempt limit across difficulty changes; verify invalid difficulty
     is rejected and all levels have different questions. Submit a correct answer; verify one point
     appears in both rankings. Retry from multiple tabs; verify no extra award.
   - A different date is rejected; confirm Kyiv day rollover, period filters,
     zero-result villages, ties, and leaderboard updates across accounts.
   - Verify results from all three difficulties on different days. Compare each
     category and overall across all five periods; overall points must equal
     the sum of awarded category points without duplicates. Include unscored
     villages and users, check my rank and changes to village averages. Reject
     unknown ranking filters.
   - Check invalid village/name, direct table denial for both browser roles,
     attempted village changes after scoring, withdrawal/rejoin and suspension.
   - Check 320, 390, 640, 768, 1024 and 1440 px widths, portrait/landscape,
     touch targets, text enlargement, keyboard, English/Ukrainian and all navigation links.
5. Review the proposed privacy/terms changes and user-facing scoring rules.
   Apply migration to production only after successful tests and approval, then
   merge/publish. No home server migration is required for this stage.

## Local checks

Run `node --check games.js`, `node --check chat.js`, `node --check i18n.js`,
and `node --check villages.js`. Browser regression scenario:
`node tests/game-club-ui.cjs` (requires Playwright and installed Chromium).
The browser scenario uses a mock adapter; it cannot prove PostgreSQL security
or concurrency. Actual migration and real-account testing are mandatory.
