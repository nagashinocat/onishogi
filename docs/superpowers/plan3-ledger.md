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
Task 9: re-review approved; follow-ups for publish step: config test asserts SHARE_BASE_URL==='' (update when setting real URL); replay test loop needs tick cap
Task 10: done (commits af215d1..932980b); e2e clean; dist 5.31 MB (models 4.48 MB)
Ruling: battles end in ~10–30 s (general sniped fast) — too short for "watching your tactics play out"; add a pacing task (10b) before cards: constants-only, target typical stage battle 60–120 s — spec intent (watching the answer of your strategy) — cost: re-tuned stage difficulty
Task 10b: done (b0e4ec6..36dadde) medians 63–92 s, win s1 87 → s5 27
Task 10b: review approved (minors: self-compare strategist hp test; weak general-hp test; stale comments; tools/.e2e-dbg.tmp.mjs committed — remove in final polish)
Task 10: fix round 1 (howto accuracy, re-upload e2e, releaseGpu test, strategy badge) commits interleaved with 10b, final 5e94382
Task 10: re-review clean; follow-up: scheme badge first chars collide (落石/落とし穴, 毒煙/毒落とし穴, 爆弾投擲/爆ぜる柵) → Task 11 uses card-art icon badges
Ruling: unreachable hidden schemes become stage-clear rewards (s1 影武者, s2 爆ぜる柵, s3 爆弾投擲, s4 毒落とし穴, s5 麻痺毒散布) in addition to the stage's enemy schemes — keeps discovery without changing tuned stage difficulty — cost: none
Task 11: done (5528300..93266bc) incl. reward ruling + pop pause
Ruling: discovering an enemy secret scheme by name (from name-only events) is intended — spec 14 'seen used by the enemy' — cost: none
Task 11: fix round 1 addressed (b9d15e4), re-review approved; minor: reachability test greps sim source; cards-*.png need re-shoot after Task 12
Task 11: complete (5e94382..b9d15e4)
Task 12: done (5f01e89) Mochiy Pop One + fallbacks; glyph coverage checked; minor: pause within 0.3s hides unbounced chars; headless fallback still shows 鬨 as 開 in non-pop UI text
PUBLISHED: artifact 92db86d2-c535-4030-ba44-9dbfeec56da7 version 1795820975-a258 (https://claude.ai/artifact/K8omndmDUVuXU1XoV6Dvv2); SHARE_BASE_URL set; check-ins stopped
