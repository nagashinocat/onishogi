# SDD ledger — plan: docs/superpowers/plans/2026-11-28-battlefields.md
User chose A+B at 10:25. Task 1 (visuals) runs in parallel with plan 6 sim tasks; Tasks 2–3 after plan 6 Tasks 1–3.
Task 1 implementer aeb44f3a8b453296c: DONE (5a8c9b9 wip, e952b2f). BASE 20c6a3b; review package limited to atmosphere/scene/test/screens paths (plan-6 commits interleave).
Controller visual check of look-*.png: (a) the battle field rectangle keeps the same bright green stripes on every map — season colour only applies outside it (谷道 green field on desert, 高台 green on autumn); (b) 森 canopy fully hides own units under trees; (c) screenshots are cluttered by 新発見/一時停止/pop overlays.
Task 1 review ae6d0ebf02caf4d7f: spec ❌ — 6 Important (field palette per map, forest hides own units, blue shots missing, cluttered shots, tests config-only, receiveShadow added). Fix round 1/5 dispatched (resume aeb44f3a8b453296c), FIX_BASE e952b2f
Task 1 fix round 1: a76e862 (touched also effects.js __cleanShot, battle.js revealOwn, screenshot --looks). Re-review dispatched a4167041078167697 → task-1-rereview-1.md
Task 1: fix round 1/5 (6 addressed, 0 open; commits e952b2f..a76e862)
Task 1: minor (deferred): REVEAL_MAX 12 silent cap; per-frame array alloc in revealOwn + 12-iter leaf shader loop (mobile cost); texture-upload assertion skipped for 3 maps.
Task 1: complete (commits 20c6a3b..a76e862 [own paths], review clean)
Task 2 (terrain mechanics) waits for plan 6 Tasks 2–3 (shared sim files).
Task 2 BASE 1f76471; implementer dispatched afdbb650de940eb13 (opus), parallel with plan6 Task 4. Ruling: 'shallow' replaces 'river'; bridges/gates visible to both sides.
Task 2 BASE (actual) 1f76471. Implementer afdbb650de940eb13: DONE_WITH_CONCERNS (e8d9e79, 1c15020, 3beb200). npm test 545/1 todo, ~318s.
Ruling: downhillMeleeMul applies to melee/balanced only (ranged keep highRangeMul, no stacking) — "近接も" means melee also gets a high-ground bonus. Cost: high ground less dominant for ranged than implemented.
Ruling: accepted picks bridgeHp 100, gateHp 400, NAV costs, falling-bridge units moved to bank undamaged. Shooting over castle wall into fort accepted for now (balance in Task 4).
Concern routed: 'shiro' in share MAP_CODES → plan6 Task 4 agent told. Terrain drawing → Task 3. s3/s4 rebalance → stage redesign.
Task 2 review dispatched (opus) → task-2-review.md
Task 2 review a17d4ac2c242b0328: spec ❌ — Important: (1) ranged get downhill ×1.2; (2) kishuuRoute/scheme-post snapping ignores gates/bridges. Minor guardPoint/revive ignore objects pulled into fix.
Task 2: minor (deferred): gate-hit targeting by non-siege units and over-the-wall ranged fort hits — design call at balance; see task-2-review.md.
Task 2: fix round 1/5 dispatched (resume afdbb650de940eb13), FIX_BASE 3beb200
Task 2 fix round 1: 9dd0352 (npm test 549/1 todo; s3 40% s4 40%). Re-review dispatched (sonnet) → task-2-rereview-1.md
Task 2: fix round 1/5 (3 addressed, 0 open; commits 3beb200..9dd0352)
Task 2: minor (deferred): revive fallback point (FORTS.y + ANCHOR_FORWARD) not passability-checked.
Task 2: complete (commits 1f76471..9dd0352 [own: e8d9e79 1c15020 3beb200 9dd0352], review clean)
Ruling: Task 3 (terrain visuals + stage 6) waits for plan6 Task 4 to land — both touch web/src/ui/miniMap.js and game/stages.js; cost: ~one task of serial wait.
Task 3 BASE e47c5bf; implementer dispatched (opus) in parallel with plan6 Task 4 review/fix. Ruling: stage 6 unlocks after s5, difficulty ≈ s5+.
Ruling (plan6 ledger): plan6 Task 5 + plan7 Task 4 combined balance task after Task 3.
Task 3 implementer a54732fb9f7e6b59b: DONE_WITH_CONCERNS (12561ad..c3fe03c, 10 commits). npm test 564/1 todo. s6 20% (= s5). Concerns: bridge float-hp never falls (7.5e-14); battle.js move ripple old height; gate breaks in ~2-4 s; howto 14 pages, e2e not run; moon under HUD on shiro.
Controller visual check: 城攻め night scene reads well; 門破った！ banner overlapped by a pop word; gate falls ~4 s into battle (too fast — balance).
Task 3 review dispatched (opus) → task-3-review.md
Task 3 review a64966a10f87f2b29: spec ✅, quality needs-fix. Important: (1) bridge float hp never falls; (2) object labels under pop words.
Ruling: object HP quantised to 1/256 after each damage step; falls at hp<=0. Gate HP 400 unchanged here → balance task (gate breaks ~4 s: too fast).
Minors pulled in: ripple groundHeight, moon under HUD, run full e2e, mori/tanimichi terrain shots. Others → final triage (task-3-review.md).
Task 3: fix round 1/5 dispatched (resume a54732fb9f7e6b59b), FIX_BASE c3fe03c
Task 3 fix round 1: 9ccbbb3, 0cc2978. npm test 566/1 todo; e2e --final ok. s5 20% s6 13%; gate breaks tick 245, bridge falls tick 349. Re-review dispatched (sonnet) → task-3-rereview-1.md
Task 3: fix round 1/5 (6 addressed, 0 open; commits c3fe03c..0cc2978)
Task 3: complete (commits 9dd0352..0cc2978, review clean)
Task 4 merged into plan6 Task 5 (combined balance). BASE 0cc2978
Published with plan 6 (1795861747-3d8f). Plan 7 done.
