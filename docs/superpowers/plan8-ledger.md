# SDD ledger — plan: docs/superpowers/plans/2026-11-28-knockback-skills.md
User approved spec 17 (20:28 OK). ×3 speed done by controller 495a6e0.
Task 1 BASE 2631191
Task 1 implementer dispatched: ad8aa549a83480f4c (opus). Rulings in dispatch: skills decided from pre-tick state for both teams, then damage→knockback→stagger; skill replaces normal attack that tick; powerShot pushes toward target's own fort.
Task 1 implementer ad8aa549a83480f4c: DONE_WITH_CONCERNS (374d0bd, 3f1f301, dbc5867). 615 pass / 2 fail (castleGate: defended gate breaks 25 s; undefended-faster). Stages 71/100/60/73/56/53 — order broken → Task 3.
Ruling: posted ambushers knocked off their post walk back to it while staying hidden; scheme location unchanged. Cost: ambush slightly fragile.
Ruling: extra exclusions (holdUntil, busyUntil, staggered) accepted.
Ruling: shove fires only if a visible enemy is in the front box; no target → no step, no cooldown. Other picks (20-tick ally-hit window, 2.5×2 m box) accepted.
Ruling: castleGate tests marked todo until Task 3 (balance) — Task 3 MUST re-enable.
Task 1 review dispatched.
Task 1 review ac5c4126af0bf7ffd: spec ❌ — 3 Important (shove w/o target; posted not returning; gate tests not todo). Fix round 1/5 dispatched (resume ad8aa549a83480f4c), FIX_BASE dbc5867
Task 1 fix round 1: c73d5a4 f0dd103. npm test 0 fail 2 todo. visibleHits helper added. Re-review dispatched.
Task 1: fix round 1/5 (3 addressed, 0 open; commits dbc5867..f0dd103)
Task 1: minor (deferred → Task 2): visibleHits drops killing blows (visibleEnemyIds only living); null event throws. Two schemes-placed post tests keep noAutoSkills.
Task 1: complete (commits 2631191..f0dd103, review clean)
Task 2 BASE f0dd103
Task 2 implementer dispatched: aea03dbdf51272793 (opus); carries visibleHits killing-blow + null-guard minors.
Task 2 implementer aea03dbdf51272793: DONE_WITH_CONCERNS (69dabd6 95310cc 1457041 55cba90 8eff655). Zukan tabs now 3×2 grid. Pre-existing bug: カン！ checks role 'balanced' vs sim 'balance'. Review dispatched.
Task 2 review a819f2a9b0ed6ca11: spec ✅, quality needs-fix — 2 Important (hidden prior spot drawn; 'balanced' role bug silencing カン！/ズバッ). Zukan 3×2 approved. Pulled in: bolder spin/shove effects, regenerate zukan shots. Fix round 1/5 dispatched (resume aea03dbdf51272793), FIX_BASE 8eff655
Task 2 fix round 1: a26cb9a 1fde6fe; npm test ok (2 todo); e2e ok. Re-review dispatched.
Task 2: fix round 1/5 (2 addressed + pulled-in minors, 0 open; commits 8eff655..1fde6fe)
Task 2: minor (deferred): zukan header 見つけた N/60 partly under 🔊 (predates).
Task 2: complete (commits f0dd103..1fde6fe, review clean)
Task 3 BASE 1fde6fe
Task 3 implementer dispatched: a6b03f69a7de9094c (opus).
Task 3 implementer a6b03f69a7de9094c: DONE_WITH_CONCERNS (a447200, 5247e22). Stages 97/89/73/65/41/33; gateHp 1100; spin 2 m / 12 s; npm test 614/0/0; e2e ok.
Ruling: spin and shove cannot hit/knock across fence, castle wall or closed gate (powerShot unaffected) — physically intuitive and fixes defenders being thrown inside through the gate; cost: melee skills slightly weaker at chokepoints.
Ruling: s1 97% / s2 89% accepted (early stages easy; order holds).
Task 3: extra round dispatched to implementer before review (wall rule); review will cover a447200..HEAD.
Task 3 wall-rule round: 198e1ea 5dcbd27 6e7fcc9. Stages 97/91/75/65/52/32; gateHp 950 (defended min 49 s; all-siege 8/75; undefended 30.6 s); max combo 74.2%; npm test 619/0/0. Deep water also blocks spin/shove (accepted). Review dispatched.
Task 3 review a980cb21771362ae8: spec ✅, approved; Important 1 (own closed gate doesn't block own spin/shove → defenders hit through it) needs ruling.
Ruling: accept as defender advantage — own gate is passable to its owner, so consistent; documented in spec 17. Cost: castle defence strong (all-guard 81% vs all-siege on shiro; all-siege breaks defended gate 8/75).
Task 3: minor (deferred): m1–m7 in task-3-review.md; all-siege gate test margin 8 vs threshold 5.
Task 3: complete (commits 1fde6fe..6e7fcc9, review clean after ruling)
Final review aa01a5268f0cd28c2: publishable; Important: powerShot effects desync at ×2/×3 (two clocks). Fix wave dispatched (opus) incl. lineClear comment, spec 17 shove line, untrack stray feedback-round report. FIX_BASE d121657
Final fix wave d47cf5d 45b6b9b: re-review clean (ad38293b6dad759d9). Minor deferred: potion lob sound/effect clock split at ×2/×3 (predates plan 8); skill sound clock flush allocs small arrays briefly.
Published 1795912240-d088. Plan 8 done.
