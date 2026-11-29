# SDD ledger — plan: docs/superpowers/plans/2026-11-29-festival-look-and-sound.md
User approved all (11:59 全部OK): start screen art, festival look, koto BGM with FluidR3 credit, formation type bonuses (spec 18–20).
Ruling: Task 3 (audio) runs in parallel with Task 1 (UI) — disjoint dirs. Task 2 after Task 1; Task 4 after Task 2 (strategy screen overlap).
User 12:00 clarified spec 18: only one type, player picks among qualifying; never on preset formations. Spec updated.
Task 1 BASE e8aa7ec; Task 3 BASE same
Task 1 dispatched a19b61e3eb49865c1 (opus); Task 3 dispatched a777c1f15f1ca2808 (opus), parallel.
User 12:04: horagai as real instrument → added to Task 3 (sample-based brass + breath, swell then drop; synth fallback).
Task 3 a777c1f15f1ca2808: DONE_WITH_CONCERNS (25b28db 667a596 205e6d3). 30 files 449 KB (+mp3.txt dup → ~1.05 MB in artifact). vite.config touched. Not listened by ear.
Task 3 review a682c2241781bedbe: spec ✅, approved.
Task 3: minor (deferred): one failed sample drops all (no retry); credit line may wrap at 375 px; tracked wav/screens modified uncommitted.
Task 3: complete (commits 25b28db..205e6d3, review clean). Awaiting user's listening feedback.
Task 1 a19b61e3eb49865c1: DONE_WITH_CONCERNS (c77f7e7 280fa33). start.webp 271 KB + castle.webp 6 KB. Build chunk >1000 kB warning (audio?). Controller visual: menu melee oni club renders as a black blob under the purple light.
Task 1 review a96dceaa6a935ca17: spec ✅, needs-fix — Important: stage descriptions clamped to 2 lines (hints lost). Club black = model colour, not a regression. Chunk warning: raise limit to 1100. Fix round 1/5 dispatched (resume a19b61e3eb49865c1) with minors, FIX_BASE 280fa33
Task 1: fix round 1/5 (1 Important + minors addressed; commits 280fa33..0606813)
Task 1: complete (commits e8aa7ec..0606813, review clean)
Task 2 BASE 0606813
Task 2 dispatched a2c3dba4e6fcbf652 (opus).
Task 2 a2c3dba4e6fcbf652: DONE_WITH_CONCERNS (5ec87c5 d2d643e). Strategy field 14 px smaller; pop.css/sound.css touched; 陣形技 button kept blue.
Task 2 review a0d4c01d3e9576de7: spec ✅ approved; 1 Important (battle sound button lost circle). Fix round 1 dispatched (+375 piece overlap minor). Pre-existing sound-button overlap on result/challenge: deferred.
Task 2: fix round 1/5 (addressed; ac8b688). Minor deferred: strategy pieces 22 px on 375×667 (below 44 px; drag targets as before); pre-existing sound-button overlap on result/challenge.
Task 2: complete (commits 0606813..ac8b688, review clean)
Task 4 BASE ac8b688
Task 4 dispatched a9d6f10df93df7124 (opus). Ruling: brief's '同数の優先' superseded by spec 18 (player picks); v2 share codes load with formationType null.
Task 4 a9d6f10df93df7124: DONE_WITH_CONCERNS (26bba4c c08e767 082baae). npm test 666; e2e ok. Share v3 (v2 loads, type null).
Ruling: enemy fort HP visible (fort is a building) — 鉄壁の陣 inferable from it; accepted.
Ruling: rename 鉄壁の陣 → 堅城の陣 to avoid clash with existing 鉄壁 formation bonus (id stays tekiheki or rename to kenjou — implementer's choice, keep share compat).
Task 4 review dispatched.
Task 4 review a6d98cd2376645e84: spec ✅ approved; rename to touch id (kenjou) + art. Fix round 1 dispatched. User 14:52 OK; asked about gacha → proposed cosmetic 福引 (awaiting direction).
Task 4: fix round 1/5 (rename + minors addressed; 9e618a6)
Task 4: minor (deferred): share codes 6/7 untested; no indicator when type card scrolled out; formation name keeps preset name after edit (pre-existing). Balance question: 堅城の陣 qualifies for almost every custom formation → Task 5.
Task 4: complete (commits ac8b688..9e618a6, review clean)
Task 5 BASE 9e618a6
Task 5 dispatched a7cd8c162da6f0320 (opus). User 14:56: name tags local-only (not in share codes) — for the upcoming gacha/nameplate plan.
User 15:41 OK → spec 21 (lottery/nametags/dress-up) committed; plan 10 after plan 9 publish.
Task 5 a7cd8c162da6f0320: DONE_WITH_CONCERNS (0a8b44a 5aca4f1). kenjou ×1.8, mouko ×1.03, kongou ×0.97, jiu ×1.08, takanome +1 m. Custom+best type vs preset 61%.
Task 5 review a06f291911b3c0b74: spec ✅ approved; Important: stale value comments in src/sim/formationTypes.js:4-7 (fold into next change).
Waiting on user: A (keep balanced small numbers) vs B (bigger numbers, threshold 5+).
Task 5: complete (commits 0a8b44a..5aca4f1, review clean pending comment fix). Final whole-branch review dispatched aef6ad05af916cf4e (opus) while waiting for user A/B.
User 18:50: A — keep balanced small type numbers. Spec 18 table to be updated to the tuned values in the final fix wave.
User 18:51: wants a vertical version of the promo to insert at game start → vertical render dispatched to acacbe3567b1e43f6; integration (intro movie in game) to be designed after plan 9 publish.
Final review aef6ad05af916cf4e: with fixes — Important: stale type comments + spec 18 table; CC BY credit lacks license URL and modification note. Ruling: expand credit (license compliance). Final fix wave dispatched (sonnet). Post-publish check: .mp3 served or .mp3.txt fallback works.
Final fix 306fc33; re-review clean (howto 15 pages ok at 375×667).
Published 1795959447-1e1d (75 files; mp3 served as audio/mpeg — mp3.txt fallback also shipped). Plan 9 done.
Next: intro movie (vertical) integration + plan 10 (spec 21 lottery/nametags/dress-up).
