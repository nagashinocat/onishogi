# SDD ledger — plan: docs/superpowers/plans/2026-11-30-fukubiki-and-dressup.md

Spec: docs/superpowers/specs/2026-11-27-oni-senryaku-design.md §21
Branch: playable-web

## Preflight
- Ruling: spec §21 mentions 星 rewards, but the game has no stars — koban table uses win/first clear/general instead — cost if wrong: retune numbers only.
- Ruling: names and looks keyed by army slot index 0-9 (unit.slot) — strategy sheet is per slot; units carry slot — cost if wrong: migrate store.
- Ruling: shared plan context (constraints, numbers, prize table) handed to every implementer as plan-common.md.
- User approved plan 2026-12-01 ("お願い"); method: subagent-driven (as plans 6-9).
Task 1: implemented ee29836 (base 2eb4cb3); review dispatched
Task 1: complete (commits 2eb4cb3..ee29836, review clean; minors parked: session fallback untested, stale read when setItem fails, tautological encode test, trailing space after cut)
Ruling: full `npm test` takes ~20 min (sim balance tests); per-task implementers run `node --test "test/web/*.test.js"` + focused files; full suite once at Task 8 — cost if wrong: a sim regression found late (tasks don't touch src/sim).
Task 2: dispatched (base ee29836)
Task 2: review needs fixes (Important: kobanGiven leaks through rematch); fix round 1 sent to implementer (review head 89a867e)
Task 2: fix round 1/5 (1 addressed, 0 open — kobanGiven leak; commits 89a867e..7004a6d)
Task 2: complete (commits ee29836..7004a6d, review clean)
Task 2: minor (deferred): withoutKobanMark exported but screens strip inline (3 places); regression test doesn't cover inline strips
Task 3: dispatched (base 7004a6d, opus, agent ab83042a71130a8e6)
Task 3: implemented 7004a6d..cb93a41 (DONE_WITH_CONCERNS: tags tiny ~16x6px, stacking in tight formations, +20% render time SwiftShader); review dispatched (opus)
Task 3: complete (commits 7004a6d..cb93a41, review clean)
Task 3: minor (deferred): layoutTags per-frame allocations; battle draws invisible close-up items (~13 draws/oni) — consider battleOnly opt in Task 8; HP bar heights vary + tags stack ~2.4m (asked user about tag size); unused v.tint; bake() null-guard for mismatched attrs
Task 4: dispatched (base cb93a41, sonnet, agent a4d53b59268655799)
Task 4: implemented cb93a41..1c3ebfb; review dispatched
Task 4: review needs fixes (Critical: set() no-op on live scene); fix round 1 sent (review head 1c3ebfb)
Task 4: fix round 1/5 (1 addressed, 0 open — set() no-op; also fixed skeleton boneTexture leak; commits 1c3ebfb..b3b232b)
Task 4: complete (commits cb93a41..b3b232b, review clean)
Task 4: minor (deferred): check-oni-stage.mjs prints counts without asserting; rebuild path has no node test (needs WebGL); a stage must not be open alongside battle/title renderer
Task 5: dispatched (base b3b232b, sonnet, agent aad17b41bdf4a77e4)
Task 5: implemented b3b232b..5bf4201; review dispatched
Task 5: complete (commits b3b232b..5bf4201, review clean)
Task 5: minor (deferred, FIX IN FINAL WAVE): named-piece inline z-index 21-30 can paint over the settings/place sheets and beats .dragging/.selected
Task 5: minor (deferred): flushWard saves whole wardrobe (cross-tab staleness); aria-label not live while typing; .st-pname 9.5px overlaps at 375
Task 6: dispatched (base 5bf4201, opus, agent abd17ee290213b967)
Task 6: implemented 5bf4201..04607fa; review dispatched (opus)
Task 6: complete (commits 5bf4201..04607fa, review clean)
Task 6: minor (deferred, FIX IN FINAL WAVE): leaving mid-spin keeps garagara audio up to 1.5s and confetti cleanup setTimeout untracked; .fk-ex-veil z-index under stall parts
Task 6: minor (deferred): no screen-level flow test (puppeteer only)
Task 7: dispatched (base 04607fa, sonnet, agent a29b634a475b63add)
Task 7: implemented 04607fa..bf97547 (howto 16 pages, e2e passes ~9m); review dispatched
Task 7: complete (commits 04607fa..bf97547, review clean)
Task 7: minor (deferred): .ds-prize-name nowrap may clip long names at 375; e2e doesn't shoot new howto page/dress tab; final-howto-*.png stale numbering
Final review: dispatched (opus, 2eb4cb3..bf97547)
Final review: With fixes — Important: named-piece z-index over sheets. Minors chosen for the single fix wave: battle draws only hair/pole/top/weapon(material) ; cleanName trim after cut; hair shader cache key; hero kill count from events (sim caps kills at 5); shared prizeChip module; drop duplicate markCleared; reload wardrobe before each save; screenshot-check .fk-ex-veil.
Ruling: battle dress filtered to hair/pole/top/weapon-material, happi excluded in battle — plan says battle-visible are hair/pole/top/tag; ~20% render cost — cost if wrong: user wants happi visible in battle (one-line opt change).
Ruling: garagara audio tail (≤1.5s) after leaving mid-spin left as is — harmless — cost if wrong: brief stray sound.
Ruling: name-tag size unchanged (user not yet answered) — cost if wrong: one constant TAG_W.
Final fix wave: dispatched (sonnet, agent a0b306418614ca088, base bf97547)
Final fix wave: 9/9 addressed (commits bf97547..268a63e)
Ruling: parked — named pieces' inline z-index still beats .selected/.dragging among named neighbours (pre-existing, not a regression; sheets now cover pieces) — cost if wrong: a dragged named piece can slip under a neighbour's label until next fix.
Task 8: full npm test 751/751, build OK, published artifact version 1796092134-f689
