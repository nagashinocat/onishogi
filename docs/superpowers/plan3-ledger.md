# SDD ledger — plan: docs/superpowers/plans/2026-11-27-playable-web.md
Spec: docs/superpowers/specs/2026-11-27-oni-senryaku-design.md. Worktree /home/claude/oni-web, branch playable-web (from rules-expansion 16249fb; rebase onto rules-expansion after its Task 11 tuning).
User 15:21: build everything through to a playable build and show it, no check-ins.

## Pre-flight scan
| Tasks | Finding | Ruling |
|---|---|---|
| 1 self | assets read from /mnt/user-data/uploads (read-only) | ok; output committed to web/public/models |
| 2..9 | sim API from plans 1–2 (validateArmy, createBattle, stepBattle, detectFormationBonuses, ULTIMATES, SCHEMES, BONUSES, snapPoint) | consistent |
| 3,4,5 visual | no unit tests possible | Ruling: verification via tools/screenshot.mjs with /usr/bin/google-chrome (puppeteer-core); screenshots reviewed by the task reviewer (Read the PNGs) — cost: subjective checks |
| 10↔3 | screenshot tool needed from Task 3 on | Ruling: create tools/screenshot.mjs in Task 3 (minimal), extend in Task 10 |
| 6 self | battle loop test runs headless | ok |
| 9 self | X intent URL uses twitter.com/intent/tweet | ok (x.com redirects) |
Task 1: minor (deferred): writes before validating; non-unique prefix match; summed vertex count; dynamic import; env default path
Task 1: complete (commits 16249fb..35a295a, review clean)
Task 2: minor (deferred): fallback message test weak; showScreen in main.js → import cycle risk (Ruling: later screens receive showScreen via params or import from a separate router module); stub screens; engines field
Task 2: complete (commits 35a295a..110cce8, review clean)
Task 3: controller visual round (framing/contrast) + fix round (disposal/perf/PCFShadowMap) — all addressed; commits 110cce8..897fb92
Task 3: minor (deferred): pick ignores terrain height (~0.7–1.4 m on high ground/walls); blob() assumes untransformed parent; forceContextLoss → battle must mount a fresh canvas each match
Task 3: complete (commits 110cce8..897fb92, review clean after 2 rounds)
Task 4: fix round 1/5 (4 addressed; commits 235289f..11ca9c8)
Task 4: minor (deferred): computePose allocations; first-death shader hitch (warm up via renderer.compile); hit reaction before strike lands; strategist identity leaks via motion (spec only hides general); no automated enemy-hiding test
Task 4: complete (commits 897fb92..11ca9c8, review clean after 1 fix round)
Task 5: minor (deferred): per-tick Map/Set allocations; bonus label spam without hysteresis (add 3s per-id cooldown later); pool caps 56/28; domCleanup grows; shared decoy cloth geometry; enemy trap trigger dust (acceptable)
Task 5: complete (commits 11ca9c8..927d936, review clean)
Task 6: fix round 1 (failure paths/polish) + round 2 (idle facing, visibility wiring, duplicate-scheme text) — addressed; commits 0aa2ff7..e9b3dfd (incl. merge d1ddfe7)
Task 6: minor (deferred): own attack on hidden enemy draws impact at real position (small leak); enemy isGeneral carried in snapshots (fragile); stale rig/fx screenshots
Task 6: complete (review clean after 2 rounds)
Task 7: review Approved (minors only); controller chose to fix minors 1–5 in a3e8dd1 (minor-only round, no re-review gate needed)
Task 7: complete (commits e9b3dfd..a3e8dd1, review clean)
Task 8: fix round 1 (4 addressed; commits a4337e7..e5053b6). Difficulty s1 100% s2 80% s3 60% s4 53% s5 27% (naive scripts)
Task 8: minor (deferred): acceptance test guard weak; s5 ultimate not-enough-alive 5/15; battles end in 10–30 s (sim pacing — surface to user)
Task 8: complete (commits a3e8dd1..e5053b6)
2026-11-27 20:15: server restart interrupted Task 9 (uncommitted work survived; agent resumed). User asked for restart-safety: implementers now commit WIP often and keep a Progress list in their report; controller schedules periodic check-in messages.
Resume guide: plan-3 worktree /home/claude/oni-web (branch playable-web). Tasks 1–8 complete. Task 9 in progress (agent adbaa4b2a12c030e9). Remaining: 9, 10 (howto + polish + e2e), 11 (cards/zukan/discovery with hints), 12 (pop lettering), final review, then publish web/dist as a claude.ai artifact (publish_files) and send link.
Task 9: review approved-with-fixes; fix round 1 (5 addressed; commits 5a56b91..af215d1)
Task 9: minor (deferred): valid-checksum random fuzz test; trial-loss link explanation; toast overlaps logo kana
Task 9: complete (commits 880008b..af215d1)
